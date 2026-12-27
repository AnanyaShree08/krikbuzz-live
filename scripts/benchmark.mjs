import pg from "pg";
import { once } from "node:events";
import { WebSocket } from "ws";
import assert from "node:assert/strict";
const url = new URL(process.env.DATABASE_URL);
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Local PostgreSQL required");
const control = new pg.Pool({ connectionString: url.href });
const schema = "benchmark_" + process.pid + "_" + Date.now();
await control.query("CREATE SCHEMA " + schema);
url.searchParams.set("options", "-c search_path=" + schema);
process.env.DATABASE_URL = url.href;
delete process.env.GROQ_API_KEY;
delete process.env.GEMINI_API_KEY;
const { pool, initDb } = await import("../dist/db.js");
const { app } = await import("../dist/app.js");
const { attachWs } = await import("../dist/ws.js");
const { addBall } = await import("../dist/balls.js");
const server = app.listen(0, "127.0.0.1");
attachWs(server);
await once(server, "listening");
const host = "127.0.0.1:" + server.address().port;
const sockets = new Set();
let cursor = 0;
async function viewers(n) {
  return Promise.all(
    Array.from({ length: n }, async () => {
      const socket = new WebSocket("ws://" + host + "/ws?matchId=demo&since=" + cursor);
      sockets.add(socket);
      const frames = [];
      socket.on("message", (data) => frames.push(JSON.parse(data).seq));
      await once(socket, "open");
      return { socket, frames };
    }),
  );
}
async function waitFor(group, count) {
  const until = performance.now() + 4000;
  while (group.some((c) => c.frames.length < count) && performance.now() < until)
    await new Promise((resolve) => setTimeout(resolve, 1));
}
try {
  await initDb();
  for (const n of [10, 50, 100]) {
    const group = await viewers(n);
    const latency = [],
      api = [];
    for (let i = 1; i <= 12; i++) {
      let start = performance.now();
      await addBall("demo");
      await waitFor(group, i);
      latency.push(performance.now() - start);
      start = performance.now();
      const response = await fetch("http://" + host + "/api/matches");
      assert.ok(response.ok);
      await response.json();
      api.push(performance.now() - start);
    }
    const expected = Array.from({ length: 12 }, (_, i) => cursor + i + 1);
    for (const c of group) {
      assert.deepEqual(c.frames, expected);
      c.socket.terminate();
    }
    cursor += 12;
    await addBall("demo");
    await addBall("demo");
    const reconnected = await viewers(n);
    await waitFor(reconnected, 2);
    for (const c of reconnected) {
      assert.deepEqual(c.frames, [cursor + 1, cursor + 2]);
      c.socket.terminate();
    }
    cursor += 2;
    console.log({
      connected: group.length,
      reconnected: reconnected.length,
      missing: 0,
      duplicates: 0,
      worstMs: Math.ceil(Math.max(...latency)),
      apiMaxMs: Math.ceil(Math.max(...api)),
      combinedRssMiB: Math.round(process.memoryUsage().rss / 1048576),
    });
  }
} finally {
  for (const s of sockets) s.terminate();
  server.close();
  await pool.end();
  await control.query("DROP SCHEMA " + schema + " CASCADE");
  await control.end();
}
