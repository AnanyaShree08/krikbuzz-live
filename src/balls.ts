import { pool } from "./db.js";
import { scoreboard, type Ball } from "./cricket.js";
import { BUCKETS, points } from "./predict.js";
import { templateLine } from "./commentary.js";
import { demoDelivery } from "./demo.js";
import { inningsOver, nextBall, OVERS } from "./simulator.js";

export type BallMessage = Ball & { type: "ball"; matchId: string; seq: number; cycle: number; commentary: string };
export const listeners: ((m: BallMessage) => void)[] = [];

export async function ballsSince(matchId: string, since: number): Promise<BallMessage[]> {
  const { rows } = await pool.query(
    "SELECT seq, cycle, data, commentary FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq", [matchId, since]);
  return rows.map(({ seq, cycle, commentary, data }) => ({
    ...data, type: "ball", matchId, seq, cycle, commentary: commentary ?? templateLine(data),
  }));
}

export async function cycleBalls(matchId: string, cycle: number): Promise<Ball[]> {
  const { rows } = await pool.query(
    "SELECT data FROM balls WHERE match_id=$1 AND cycle=$2 ORDER BY seq", [matchId, cycle]);
  return rows.map(r => r.data);
}

// Runs after every ball; does something only when the over has finished.
async function scoreOver(matchId: string, cycle: number, history: Ball[]) {
  const { innings, over } = history.at(-1)!;
  const balls = history.filter(b => b.innings === innings && b.over === over);
  if (balls.filter(b => !b.extra).length < 6 && !inningsOver(history)) return;
  const runs = balls.reduce((sum, b) => sum + b.runs + b.extraRuns, 0);
  for (const bucket of BUCKETS) {
    await pool.query(
      `UPDATE predictions SET points=$6
       WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND over_no=$4 AND bucket=$5 AND points IS NULL`,
      [matchId, cycle, innings, over, bucket, points(bucket, runs)]);
  }
}

// The only over fans can predict: the next one that has not started.
export async function nextOver(matchId: string) {
  const m = (await pool.query("SELECT cycle FROM matches WHERE id=$1", [matchId])).rows[0];
  if (!m) return null;
  const cycle: number = m.cycle;
  const history = await cycleBalls(matchId, cycle);
  const last = history.at(-1);
  if (!last) return { cycle, innings: 1, over: 1 };
  if (!inningsOver(history) && last.over < OVERS) return { cycle, innings: last.innings, over: last.over + 1 };
  return last.innings === 1 ? { cycle, innings: 2, over: 1 } : { cycle: cycle + 1, innings: 1, over: 1 };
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
  const { rows } = await pool.query(
    `WITH advance_cycle AS (
       UPDATE matches SET cycle=$2 WHERE id=$1 AND cycle<>$2
     )
     INSERT INTO balls (match_id, seq, cycle, innings, over_no, data, commentary)
     SELECT $1, COALESCE(MAX(seq),0)+1, $2, $3, $4, $5, $6 FROM balls WHERE match_id=$1
     RETURNING seq`, [matchId, cycle, ball.innings, ball.over, ball, commentary]);
  const message: BallMessage = { type: "ball", matchId, seq: rows[0].seq, cycle, ...ball, commentary };
  listeners.forEach(send => send(message));
  await scoreOver(matchId, cycle, [...history, ball]).catch(console.error);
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
