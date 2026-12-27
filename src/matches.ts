import { limit } from "./limit.js";
import { Router } from "express";
import { pool } from "./db.js";
import { requireRole } from "./auth.js";
import {
  addBall,
  ballsSince,
  cycleBalls,
  latestInningsSummary,
  nextOver,
  serial,
  upcomingOver,
} from "./balls.js";
import { BUCKETS } from "./predict.js";
import { broadcast } from "./ws.js";
import { ask } from "./ask.js";
import { isAbusive } from "./moderate.js";
import { scoreboard } from "./cricket.js";

export const matchRouter = Router();

matchRouter.get("/", async (_req, res) => {
  const { rows } = await pool.query("SELECT id, title, cycle FROM matches ORDER BY id");
  const matches = await Promise.all(
    rows.map(async (m) => {
      const [history, previous, recap] = await Promise.all([
        cycleBalls(m.id, m.cycle),
        // The seq just before this match began: clients replay from here.
        pool.query("SELECT COALESCE(MAX(seq),0)::int AS s FROM balls WHERE match_id=$1 AND cycle<$2", [
          m.id,
          m.cycle,
        ]),
        latestInningsSummary(m.id, m.cycle),
      ]);
      return {
        ...m,
        score: scoreboard(history),
        nextOver: upcomingOver(m.cycle, history),
        since: previous.rows[0].s,
        recap,
      };
    }),
  );
  res.json({ matches });
});

matchRouter.get("/:id/balls", async (req, res) => {
  const matchId = String(req.params.id);
  const { since = "0", limit } = req.query;
  if (typeof since !== "string" || !/^\d+$/.test(since) || Number(since) > 2147483647)
    return void res.status(400).json({ error: "Bad since" });
  let cursor = Number(since);
  const pageSize = 128;
  if (limit !== undefined) {
    if (typeof limit !== "string" || !/^\d+$/.test(limit) || Number(limit) < 1 || Number(limit) > 500)
      return void res.status(400).json({ error: "Limit must be 1 to 500" });
    const page = await ballsSince(matchId, cursor, Number(limit) + 1);
    const balls = page.slice(0, Number(limit));
    return void res.json({
      balls,
      nextSince: balls.at(-1)?.seq ?? cursor,
      hasMore: page.length > balls.length,
    });
  }
  // Keep the full-history contract bounded in memory, even as new balls arrive.
  const { rows } = await pool.query("SELECT MAX(seq) AS last FROM balls WHERE match_id=$1", [matchId]);
  const through = rows[0].last ?? 0;
  if (cursor >= through) return void res.json({ balls: [] });
  res.type("json");
  let first = true;
  while (cursor < through && !res.destroyed) {
    const page = await ballsSince(matchId, cursor, pageSize, through);
    if (res.destroyed) return;
    if (!page.length) break;
    cursor = page[page.length - 1].seq;
    const chunk = (first ? '{"balls":[' : ",") + page.map((ball) => JSON.stringify(ball)).join(",");
    first = false;
    if (!res.write(chunk)) {
      await new Promise<void>((resolve) => {
        function ready() {
          res.off("drain", ready);
          res.off("close", ready);
          resolve();
        }
        res.once("drain", ready);
        res.once("close", ready);
      });
    }
  }
  if (!res.destroyed) res.end(first ? '{"balls":[]}' : "]}");
});

matchRouter.post("/:id/simulate", requireRole("admin"), async (req, res) => {
  const ball = await addBall(String(req.params.id));
  if (!ball) return void res.status(404).json({ error: "No such match" });
  res.json({ ball });
});

const loggedIn = requireRole("fan", "admin");

matchRouter.post("/:id/predictions", loggedIn, async (req, res) => {
  const { cycle, innings, over, bucket } = req.body ?? {};
  if (
    !Number.isInteger(innings) ||
    !Number.isInteger(over) ||
    !BUCKETS.includes(bucket) ||
    (cycle !== undefined && !Number.isInteger(cycle))
  ) {
    return void res.status(400).json({ error: "innings, over and bucket (0-5, 6-10, 11+) required" });
  }
  const matchId = String(req.params.id);
  const [status, body] = await serial(async (): Promise<[number, object]> => {
    const next = await nextOver(matchId);
    if (!next) return [404, { error: "No such match" }];
    if (next.innings !== innings || next.over !== over || (cycle !== undefined && next.cycle !== cycle)) {
      return [409, { error: "Predictions are open only for the next over", nextOver: next }];
    }
    const saved = await pool.query(
      `INSERT INTO predictions (user_id, match_id, cycle, innings, over_no, bucket)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
      [res.locals.user.id, matchId, next.cycle, innings, over, bucket],
    );
    if (!saved.rowCount) return [409, { error: "You already predicted this over" }];
    return [201, { prediction: { innings, over, bucket } }];
  });
  res.status(status).json(body);
});

matchRouter.get("/:id/predictions", loggedIn, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT cycle,innings,over_no AS over,bucket,points,actual,voided FROM predictions WHERE match_id=$1 AND user_id=$2 ORDER BY cycle DESC,innings DESC,over_no DESC LIMIT 50`,
    [req.params.id, res.locals.user.id],
  );
  res.json({ predictions: rows, userId: res.locals.user.id });
});
matchRouter.get("/:id/leaderboard", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT u.id AS "userId", u.name, COALESCE(SUM(p.points),0)::int AS points
     FROM predictions p JOIN users u ON u.id=p.user_id
     WHERE p.match_id=$1 AND ($2::int IS NULL OR p.cycle=$2) AND NOT p.voided GROUP BY u.id ORDER BY points DESC, u.name, u.id LIMIT 50`,
    [
      req.params.id,
      req.query.scope === "current"
        ? (await pool.query("SELECT cycle FROM matches WHERE id=$1", [req.params.id])).rows[0]?.cycle
        : null,
    ],
  );
  res.json({ leaderboard: rows });
});

// Timestamps of each user's recent messages (kept in memory: one server only).
const recent = new Map<number, number[]>();
setInterval(() => {
  for (const [id, times] of recent) if (times.at(-1)! < Date.now() - 10000) recent.delete(id);
}, 10000).unref();

matchRouter.get("/:id/chat", async (req, res) => {
  const { rows } = await pool.query(
    `SELECT c.id,c.user_id AS "userId", u.name, c.text, c.created_at AS "createdAt" FROM chat c JOIN users u ON u.id=c.user_id
     WHERE c.match_id=$1 ORDER BY c.id DESC LIMIT 50`,
    [req.params.id],
  );
  res.json({ messages: rows.reverse() });
});

matchRouter.post("/:id/chat", loggedIn, async (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text || text.length > 300)
    return void res.status(400).json({ error: "Text of 1-300 characters required" });
  const userId: number = res.locals.user.id;
  const now = Date.now();
  const times = (recent.get(userId) ?? []).filter((t) => now - t < 10_000);
  if (times.length >= 5) return void res.status(429).json({ error: "Slow down: 5 messages per 10 seconds" });
  recent.set(userId, [...times, now]);
  const duplicate = await pool.query(
    "SELECT 1 FROM chat WHERE match_id=$1 AND user_id=$2 AND text=$3 AND created_at>now()-interval '10 seconds' LIMIT 1",
    [req.params.id, userId, text],
  );
  if (duplicate.rowCount)
    return void res.status(429).json({ error: "You just sent that message. Wait a few seconds." });
  if (await isAbusive(text)) return void res.status(422).json({ error: "Message blocked by moderation" });

  const matchId = String(req.params.id);
  const { rows } = await pool.query(
    `WITH saved AS (
       INSERT INTO chat (match_id, user_id, text)
       SELECT id, $2, $3 FROM matches WHERE id=$1 RETURNING id, user_id, text, created_at)
     SELECT s.id,s.user_id AS "userId", u.name, s.text, s.created_at AS "createdAt" FROM saved s JOIN users u ON u.id=s.user_id`,
    [matchId, userId, text],
  );
  if (!rows[0]) return void res.status(404).json({ error: "No such match" });
  broadcast(matchId, { type: "chat", matchId, ...rows[0] });
  res.status(201).json({ message: rows[0] });
});

matchRouter.post("/:id/ask", loggedIn, limit(15, 60000), async (req, res) => {
  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  if (!question || question.length > 200)
    return void res.status(400).json({ error: "Question of 1-200 characters required" });
  const match = (await pool.query("SELECT id, cycle FROM matches WHERE id=$1", [req.params.id])).rows[0];
  if (!match) return void res.status(404).json({ error: "No such match" });
  const previous = /^who won (the )?(last|previous) match\??$/i.test(question.trim());
  if (previous && match.cycle === 1)
    return void res.json({ cycle: 1, answer: "No previous match is available." });
  const cycle = previous ? match.cycle - 1 : match.cycle;
  const { rows } = await pool.query(
    "SELECT seq,data FROM balls WHERE match_id=$1 AND cycle=$2 ORDER BY seq",
    [match.id, cycle],
  );
  const history = rows.map((row) => row.data);
  res.json({
    cycle,
    throughSeq: rows.at(-1)?.seq,
    innings: history.at(-1)?.innings,
    answer: await ask(previous ? "who won the match?" : question, history),
  });
});
