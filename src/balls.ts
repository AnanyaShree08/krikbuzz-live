import { pool } from "./db.js";
import { scoreboard, type Ball } from "./cricket.js";
import { BUCKETS, points } from "./predict.js";
import { templateLine } from "./commentary.js";
import { demoDelivery } from "./demo.js";
import { inningsOver, nextBall, OVERS } from "./simulator.js";
import { inningsSummary, type InningsSummary } from "./summary.js";

type StoredBall = Ball & { inningsSummary?: InningsSummary };
export type BallMessage = StoredBall & { type: "ball"; matchId: string; seq: number; cycle: number; commentary: string };
export const listeners: ((m: BallMessage) => void)[] = [];

export async function ballsSince(matchId: string, since: number): Promise<BallMessage[]> {
  const { rows } = await pool.query(
    "SELECT seq, cycle, data, commentary FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq", [matchId, since]);
  return rows.map(({ seq, cycle, commentary, data }) => ({
    ...data, type: "ball", matchId, seq, cycle, commentary: commentary ?? templateLine(data),
  }));
}

export async function cycleBalls(matchId: string, cycle: number): Promise<StoredBall[]> {
  const { rows } = await pool.query(
    "SELECT data FROM balls WHERE match_id=$1 AND cycle=$2 ORDER BY seq", [matchId, cycle]);
  return rows.map(r => r.data);
}

export async function latestInningsSummary(matchId: string, cycle: number): Promise<{ cycle: number; seq: number; summary: InningsSummary } | null> {
  const { rows } = await pool.query(
    `SELECT cycle, seq, data->'inningsSummary' AS summary FROM balls
     WHERE match_id=$1 AND cycle BETWEEN $2-1 AND $2 AND data ? 'inningsSummary'
     ORDER BY cycle DESC, seq DESC LIMIT 1`, [matchId, cycle]);
  return rows[0] ?? null;
}

// The only over fans can predict: the next one that has not started.
export function upcomingOver(cycle: number, history: Ball[]) {
  const last = history.at(-1);
  if (!last) return { cycle, innings: 1, over: 1 };
  if (!inningsOver(history) && last.over < OVERS) return { cycle, innings: last.innings, over: last.over + 1 };
  return last.innings === 1 ? { cycle, innings: 2, over: 1 } : { cycle: cycle + 1, innings: 1, over: 1 };
}

export async function nextOver(matchId: string) {
  const m = (await pool.query("SELECT cycle FROM matches WHERE id=$1", [matchId])).rows[0];
  return m ? upcomingOver(m.cycle, await cycleBalls(matchId, m.cycle)) : null;
}

async function create(matchId: string) {
  const m = (await pool.query("SELECT cycle FROM matches WHERE id=$1", [matchId])).rows[0];
  if (!m) return null;
  let cycle: number = m.cycle;
  let history = await cycleBalls(matchId, cycle);

  if (history.at(-1)?.innings === 2 && inningsOver(history)) {
    cycle++;
    history = [];
  }

  const delivery = matchId === "demo" ? demoDelivery(history) : undefined;
  const ball = delivery?.ball ?? nextBall(history);
  const commentary = delivery?.text ?? templateLine(ball);
  const played = [...history, ball];
  const finished = inningsOver(played);
  const stored = finished ? { ...ball, inningsSummary: inningsSummary(played) } : ball;
  const over = played.filter(b => b.innings === ball.innings && b.over === ball.over);
  const settled = finished || over.filter(b => !b.extra).length === 6;
  const runs = over.reduce((sum, b) => sum + b.runs + b.extraRuns, 0);
  const buckets = settled ? BUCKETS : [];
  const awards = buckets.map(bucket => points(bucket, runs));
  const { rows } = await pool.query(
    `WITH advance_cycle AS (
       UPDATE matches SET cycle=$2 WHERE id=$1 AND cycle<>$2
     ), settle_over AS (
       UPDATE predictions AS p SET points=award.points
       FROM unnest($7::text[], $8::int[]) AS award(bucket, points)
       WHERE p.match_id=$1 AND p.cycle=$2 AND p.innings=$3 AND p.over_no=$4
         AND p.points IS NULL AND p.bucket=award.bucket
     )
     INSERT INTO balls (match_id, seq, cycle, innings, over_no, data, commentary)
     SELECT $1, COALESCE(MAX(seq),0)+1, $2, $3, $4, $5, $6 FROM balls WHERE match_id=$1
     RETURNING seq`, [matchId, cycle, ball.innings, ball.over, stored, commentary, buckets, awards]);
  const message: BallMessage = { type: "ball", matchId, seq: rows[0].seq, cycle, ...stored, commentary };
  listeners.forEach(send => send(message));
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
    await addBall("demo").catch(console.error);
    setTimeout(tick, 2500);
  };
  tick();
}
