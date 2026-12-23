import { Router } from "express";
import { pool } from "./db.js";
import { requireRole } from "./auth.js";
import { addBall, ballsSince, cycleBalls } from "./balls.js";
import { scoreboard } from "./cricket.js";

export const matchRouter = Router();

matchRouter.get("/", async (_req, res) => {
  const { rows } = await pool.query("SELECT id, title, cycle FROM matches ORDER BY id");
  const matches = await Promise.all(rows.map(async m => ({ ...m, score: scoreboard(await cycleBalls(m.id, m.cycle)) })));
  res.json({ matches });
});

matchRouter.get("/:id/balls", async (req, res) => {
  const since = Number(req.query.since ?? 0);
  if (!Number.isInteger(since) || since < 0) return void res.status(400).json({ error: "Bad since" });
  res.json({ balls: await ballsSince(String(req.params.id), since) });
});

matchRouter.post("/:id/simulate", requireRole("admin"), async (req, res) => {
  const ball = await addBall(String(req.params.id));
  if (!ball) return void res.status(404).json({ error: "No such match" });
  res.json({ ball });
});
