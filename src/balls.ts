import { batchLines } from "./gemini.js";
import { pool } from "./db.js";
import type { Ball } from "./cricket.js";
import { BUCKETS, points } from "./predict.js";
import { templateLine } from "./commentary.js";
import { callDelivery, draftAhead, type CallSource } from "./live-commentary.js";
import { inningsOver, nextBall, OVERS } from "./simulator.js";
import { inningsSummary, type InningsSummary } from "./summary.js";

type StoredBall = Ball & {
  inningsSummary?: InningsSummary;
  commentarySource?: CallSource;
  commentaryModel?: string;
};
export type BallMessage = StoredBall & {
  type: "ball";
  matchId: string;
  seq: number;
  cycle: number;
  commentary: string;
};
export const listeners: ((m: BallMessage) => void)[] = [];

export async function ballsSince(
  matchId: string,
  since: number,
  limit?: number,
  through = 2147483647,
): Promise<BallMessage[]> {
  const { rows } = await pool.query(
    "SELECT seq, cycle, data, commentary FROM balls WHERE match_id=$1 AND seq>$2 AND seq<=$4 ORDER BY seq LIMIT $3",
    [matchId, since, limit ?? null, through],
  );
  return rows.map(({ seq, cycle, commentary, data }) => ({
    ...data,
    type: "ball",
    matchId,
    seq,
    cycle,
    commentary: commentary ?? templateLine(data),
  }));
}

export async function cycleBalls(matchId: string, cycle: number): Promise<StoredBall[]> {
  const { rows } = await pool.query("SELECT data FROM balls WHERE match_id=$1 AND cycle=$2 ORDER BY seq", [
    matchId,
    cycle,
  ]);
  return rows.map((r) => r.data);
}

export async function latestInningsSummary(
  matchId: string,
  cycle: number,
): Promise<{ cycle: number; seq: number; summary: InningsSummary } | null> {
  const { rows } = await pool.query(
    `SELECT cycle, seq, data->'inningsSummary' AS summary FROM balls
     WHERE match_id=$1 AND cycle BETWEEN $2-1 AND $2 AND data ? 'inningsSummary'
     ORDER BY cycle DESC, seq DESC LIMIT 1`,
    [matchId, cycle],
  );
  return rows[0] ?? null;
}

// The only over fans can predict: the next one that has not started.
export function upcomingOver(cycle: number, history: Ball[]) {
  const last = history.at(-1);
  if (!last) return { cycle, innings: 1, over: 1 };
  if (!inningsOver(history) && last.over < OVERS)
    return { cycle, innings: last.innings, over: last.over + 1 };
  return last.innings === 1 ? { cycle, innings: 2, over: 1 } : { cycle: cycle + 1, innings: 1, over: 1 };
}

export async function nextOver(matchId: string) {
  const m = (await pool.query("SELECT cycle FROM matches WHERE id=$1", [matchId])).rows[0];
  return m ? upcomingOver(m.cycle, await cycleBalls(matchId, m.cycle)) : null;
}

type Prepared = { cycle: number; index: number; ball: Ball; draft?: Awaited<ReturnType<typeof draftAhead>> };
let upcoming: Prepared[] = [];
const recentCalls = new Map<string, string[]>();
export const audience = { demo: 0 };
function prepare(cycle: number, history: Ball[]) {
  const simulated = [...history];
  const count = process.env.GEMINI_API_KEY && audience.demo > 0 ? 30 : 1;
  const batch: Prepared[] = [];
  for (let i = 0; i < count; i++) {
    const ball = nextBall(simulated);
    batch.push({ cycle, index: simulated.length, ball });
    simulated.push(ball);
    if (ball.innings === 2 && inningsOver(simulated)) break;
  }
  if (count > 1)
    void batchLines(batch.map((p) => p.ball))
      .then((lines) => {
        lines?.forEach((draft, i) => {
          if (draft) batch[i].draft = draft;
        });
      })
      .catch(() => console.warn("Gemini draft unavailable"));
  return batch;
}

// Called only inside the single-process queue shared with prediction writes.
async function create(matchId: string) {
  const m = (await pool.query("SELECT cycle FROM matches WHERE id=$1", [matchId])).rows[0];
  if (!m) return null;
  let cycle: number = m.cycle;
  let history = await cycleBalls(matchId, cycle);

  if (history.at(-1)?.innings === 2 && inningsOver(history)) {
    cycle++;
    history = [];
  }

  const prepared =
    matchId === "demo" && upcoming[0]?.cycle === cycle && upcoming[0].index === history.length
      ? upcoming[0]
      : undefined;
  const ball = prepared?.ball ?? nextBall(history);
  const recent = recentCalls.get(matchId) ?? [];
  const call = callDelivery(ball, cycle + history.length, prepared?.draft, recent);
  const commentary = call.text;
  const played = [...history, ball];
  const finished = inningsOver(played);
  const stored: StoredBall = { ...ball, commentarySource: call.source, commentaryModel: call.model };
  if (finished) stored.inningsSummary = inningsSummary(played);
  const over = played.filter((b) => b.innings === ball.innings && b.over === ball.over);
  const settled = finished || over.filter((b) => !b.extra).length === 6;
  const runs = over.reduce((sum, b) => sum + b.runs + b.extraRuns, 0);
  const buckets = settled ? BUCKETS : [];
  const awards = buckets.map((bucket) => points(bucket, runs));
  const { rows } = await pool.query(
    `WITH advance_cycle AS (
       UPDATE matches SET cycle=$2 WHERE id=$1 AND cycle<>$2
     ), settle_over AS (
       UPDATE predictions AS p SET points=award.points, actual=$9
       FROM unnest($7::text[], $8::int[]) AS award(bucket, points)
       WHERE p.match_id=$1 AND p.cycle=$2 AND p.innings=$3 AND p.over_no=$4
         AND p.points IS NULL AND p.bucket=award.bucket
     ), cancel_unused AS (UPDATE predictions SET voided=true WHERE $10 AND match_id=$1 AND cycle=$2 AND innings=$3 AND over_no>$4 AND points IS NULL
     )
     INSERT INTO balls (match_id, seq, cycle, innings, over_no, data, commentary)
     SELECT $1, COALESCE(MAX(seq),0)+1, $2, $3, $4, $5, $6 FROM balls WHERE match_id=$1
     RETURNING seq`,
    [matchId, cycle, ball.innings, ball.over, stored, commentary, buckets, awards, runs, finished],
  );
  const message: BallMessage = { type: "ball", matchId, seq: rows[0].seq, cycle, ...stored, commentary };
  recentCalls.set(matchId, [...recent.slice(-5), commentary]);
  listeners.forEach((send) => send(message));
  if (matchId === "demo") {
    const rollover = finished && ball.innings === 2;
    if (prepared) upcoming.shift();
    else upcoming = [];
    if (!upcoming.length) upcoming = prepare(rollover ? cycle + 1 : cycle, rollover ? [] : played);
    const pending = upcoming[0];
    if (!pending.draft)
      void draftAhead(pending.ball)
        .then((draft) => {
          pending.draft ??= draft;
        })
        .catch(() => console.warn("Commentary preparation unavailable"));
  }
  return message;
}

// One ball at a time, so the timer and the admin route can't collide.
let queue: Promise<unknown> = Promise.resolve();
// Balls and predictions share one queue, so a prediction can't slip in as its over starts.
export function serial<T>(job: () => Promise<T>): Promise<T> {
  const result = queue.then(job);
  queue = result.catch(() => {});
  return result;
}
export const addBall = (matchId: string) => serial(() => create(matchId));
export function startSimulator() {
  const tick = async () => {
    const started = Date.now();
    await addBall("demo").catch(console.error);
    setTimeout(tick, Math.max(250, 2500 - (Date.now() - started)));
  };
  tick();
}
