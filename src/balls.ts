import { pool } from "./db.js";
import { scoreboard, type Ball } from "./cricket.js";

export const OVERS = 5; // short innings so a full match repeats quickly
const teams = [
  ["Aarav", "Kabir", "Vihaan", "Ishaan", "Reyansh", "Arjun", "Dev", "Rohan", "Neel", "Om", "Yash"],
  ["Zayan", "Farhan", "Aditya", "Samar", "Tanish", "Ved", "Ayaan", "Harsh", "Jai", "Manav", "Parth"],
];

export type BallMessage = Ball & { type: "ball"; matchId: string; seq: number; cycle: number };
export const listeners: ((m: BallMessage) => void)[] = [];

export async function ballsSince(matchId: string, since: number): Promise<BallMessage[]> {
  const { rows } = await pool.query(
    "SELECT seq, cycle, data FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq", [matchId, since]);
  return rows.map(r => ({ type: "ball", matchId, seq: r.seq, cycle: r.cycle, ...r.data }));
}

export async function cycleBalls(matchId: string, cycle: number): Promise<Ball[]> {
  const { rows } = await pool.query(
    "SELECT data FROM balls WHERE match_id=$1 AND cycle=$2 ORDER BY seq", [matchId, cycle]);
  return rows.map(r => r.data);
}

function nextBall(history: Ball[]): Ball {
  const s = scoreboard(history);
  const inn = history.filter(b => b.innings === s.innings);
  const innings = s.innings;
  // Replay the innings to find who is on strike.
  let striker = 0, other = 1, next = 2, legal = 0;
  for (const b of inn) {
    if (b.wicket) striker = next++;
    else if (b.runs % 2) [striker, other] = [other, striker];
    if (!b.extra && ++legal % 6 === 0) [striker, other] = [other, striker];
  }
  const over = Math.floor(s.legal / 6) + 1;
  const r = Math.random();
  const extra = r < 0.04 ? "wide" as const : r < 0.06 ? "noball" as const : null;
  const wicket = !extra && Math.random() < 0.06;
  const runs = wicket || extra === "wide" ? 0 : [0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4, 4, 6][Math.floor(Math.random() * 13)];
  return {
    innings, over, ball: (s.legal % 6) + 1,
    batter: teams[innings - 1][striker],
    bowler: teams[2 - innings][10 - ((over - 1) % 5)],
    runs, extra, extraRuns: extra ? 1 : 0, wicket,
  };
}

function inningsOver(history: Ball[]) {
  const s = scoreboard(history);
  return s.legal >= OVERS * 6 || s.wickets >= 10 || (s.target !== null && s.runs >= s.target);
}

async function create(matchId: string) {
  const m = (await pool.query("SELECT cycle FROM matches WHERE id=$1", [matchId])).rows[0];
  if (!m) return null;
  let cycle: number = m.cycle;
  let history = await cycleBalls(matchId, cycle);

  if (history.length && inningsOver(history)) {
    if (history.at(-1)!.innings === 1) {
      // A blank marker starts innings 2; it is never stored.
      history = [...history, { innings: 2, over: 1, ball: 1, batter: "", bowler: "", runs: 0, extra: "wide", extraRuns: 0, wicket: false }];
    } else {
      cycle++;
      history = [];
      await pool.query("UPDATE matches SET cycle=$2 WHERE id=$1", [matchId, cycle]);
    }
  }
  const ball = nextBall(history);
  const { rows } = await pool.query(
    `INSERT INTO balls (match_id, seq, cycle, innings, over_no, data)
     SELECT $1, COALESCE(MAX(seq),0)+1, $2, $3, $4, $5 FROM balls WHERE match_id=$1
     RETURNING seq`, [matchId, cycle, ball.innings, ball.over, ball]);
  const message: BallMessage = { type: "ball", matchId, seq: rows[0].seq, cycle, ...ball };
  listeners.forEach(send => send(message));
  return message;
}

// One ball at a time, so the timer and the admin route can't collide.
let queue: Promise<unknown> = Promise.resolve();
export function addBall(matchId: string) {
  const result = queue.then(() => create(matchId));
  queue = result.catch(() => {});
  return result;
}

export function startSimulator() {
  const tick = async () => {
    await addBall("demo").catch(console.error);
    setTimeout(tick, 2500);
  };
  tick();
}
