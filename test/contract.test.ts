import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { WebSocket } from "ws";
import { app } from "../src/app.js";
import { addBall, type BallMessage } from "../src/balls.js";
import { initDb, pool } from "../src/db.js";
import { attachWs } from "../src/ws.js";

// Needs a database: set DATABASE_URL and JWT_SECRET, otherwise skipped.
test(
  "match contract, prediction settlement, recaps and reconnect replay",
  { skip: !process.env.DATABASE_URL, timeout: 15_000 },
  async (t) => {
    const database = new URL(process.env.DATABASE_URL!);
    assert.ok(
      ["localhost", "127.0.0.1", "[::1]"].includes(database.hostname),
      "Contract tests require local Postgres",
    );
    await initDb();
    const server = app.listen(0);
    attachWs(server);
    const host = `localhost:${(server.address() as { port: number }).port}`;
    const base = `http://${host}/api`;
    const post = (path: string, body: object, token?: string) =>
      fetch(base + path, {
        method: "POST",
        headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
        body: JSON.stringify(body),
      });
    const matchId = `contract-${randomUUID()}`;
    const path = `/matches/${matchId}`;
    const user = { email: `${matchId}@example.com`, password: "secret1", name: "Fan", role: "admin" };
    const admin = { ...user, email: `admin-${user.email}`, name: "Admin" };
    const groqKey = process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_KEY;
    let ws: WebSocket | undefined;
    t.after(async () => {
      if (groqKey !== undefined) process.env.GROQ_API_KEY = groqKey;
      ws?.terminate();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      for (const table of ["predictions", "chat", "balls"])
        await pool.query(`DELETE FROM ${table} WHERE match_id=$1`, [matchId]);
      await pool.query("DELETE FROM matches WHERE id=$1", [matchId]);
      await pool.query("DELETE FROM users WHERE email IN ($1,$2)", [user.email, admin.email]);
      await pool.end();
    });
    await pool.query("INSERT INTO matches (id, title) VALUES ($1, 'Contract Test Match')", [matchId]);
    const signup = (await (await post("/auth/signup", user)).json()) as any;
    assert.equal(signup.user.role, "fan");
    const { token } = (await (await post("/auth/login", user)).json()) as any;
    assert.ok(token);
    assert.equal((await post(`${path}/simulate`, {})).status, 401);
    assert.equal((await post(`${path}/simulate`, {}, token)).status, 403);
    assert.equal((await post(`${path}/chat`, { text: "hi" })).status, 401);
    assert.equal((await post(`${path}/chat`, { text: "you idiot" }, token)).status, 422);
    for (let i = 0; i < 4; i++)
      assert.equal((await post(`${path}/chat`, { text: `Ball ${i}` }, token)).status, 201);
    assert.equal((await post(`${path}/chat`, { text: "too soon" }, token)).status, 429);

    await post("/auth/signup", admin);
    await pool.query("UPDATE users SET role='admin' WHERE email=$1", [admin.email]);
    const { token: adminToken } = (await (await post("/auth/login", admin)).json()) as any;
    const pick = { innings: 1, over: 1, bucket: "6-10" };
    assert.equal((await post(`${path}/predictions`, { ...pick, cycle: 2 }, token)).status, 409);
    const concurrent = await Promise.all([
      post(`${path}/predictions`, pick, token),
      post(`${path}/predictions`, pick, token),
    ]);
    assert.deepEqual(concurrent.map((response) => response.status).sort(), [201, 409]);
    assert.equal((await post(`${path}/predictions`, pick, token)).status, 409);

    t.mock.method(Math, "random", () => 0.5); // one run on every delivery
    assert.equal((await post(`${path}/simulate`, {}, adminToken)).status, 200);
    assert.equal((await post(`${path}/predictions`, pick, token)).status, 409);
    for (let i = 1; i < 6; i++) await addBall(matchId);
    const board = (await (await fetch(`${base}${path}/leaderboard`)).json()) as any;
    assert.equal(board.leaderboard[0].points, 10);

    for (let i = 6; i < 59; i++) await addBall(matchId);
    const finalBall = await addBall(matchId);
    assert.equal(finalBall?.inningsSummary?.highlights.length, 3);
    assert.match(finalBall?.inningsSummary?.highlights[2] ?? "", /scores were level at 30/);
    const rolled = await addBall(matchId);
    assert.equal(rolled?.seq, 61);
    assert.equal(rolled?.cycle, 2);
    const { matches } = (await (await fetch(`${base}/matches`)).json()) as any;
    const recap = matches.find((m: any) => m.id === matchId).recap;
    assert.deepEqual(recap, { cycle: 1, seq: 60, summary: finalBall?.inningsSummary });

    for (let i = 0; i < 130; i++) await addBall(matchId);
    const all = (await (await fetch(base + path + "/balls?since=0")).json()) as { balls: BallMessage[] };
    assert.equal(all.balls.length, 191);
    let cursor = 0;
    const sequences: number[] = [];
    for (let i = 0; i < 4; i++) {
      const page = (await (await fetch(base + path + "/balls?since=" + cursor + "&limit=50")).json()) as {
        balls: BallMessage[];
        nextSince: number;
        hasMore: boolean;
      };
      sequences.push(...page.balls.map((b) => b.seq));
      cursor = page.nextSince;
      assert.equal(page.hasMore, i < 3);
    }
    assert.deepEqual(
      sequences,
      all.balls.map((b) => b.seq),
    );
    assert.equal((await fetch(base + path + "/balls?limit=501")).status, 400);
    const replay = (await (await fetch(`${base}${path}/balls?since=59`)).json()) as { balls: BallMessage[] };
    assert.deepEqual(replay.balls.slice(0, 2), [finalBall, rolled]);
    assert.equal(replay.balls.length, 132);
    ws = new WebSocket(`ws://${host}/ws?matchId=${matchId}&since=59`);
    const received = await new Promise<BallMessage[]>((resolve, reject) => {
      const frames: BallMessage[] = [];
      ws!.once("error", reject);
      ws!.on("message", (message) => {
        frames.push(JSON.parse(message.toString()));
        if (frames.length === 1) void addBall(matchId).catch(reject);
        if (frames.length === replay.balls.length + 1) resolve(frames);
      });
    });
    assert.deepEqual(received.slice(0, -1), replay.balls);
    assert.equal(received.at(-1)!.seq, replay.balls.at(-1)!.seq + 1);
  },
);
