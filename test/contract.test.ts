import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";
import { initDb, pool } from "../src/db.js";

// Needs a database: set DATABASE_URL and JWT_SECRET, otherwise skipped.
test("signup, login, balls and protected routes", { skip: !process.env.DATABASE_URL }, async () => {
  await initDb();
  const server = app.listen(0);
  const base = `http://localhost:${(server.address() as { port: number }).port}/api`;
  const post = (path: string, body: object) =>
    fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const user = { email: `t${Date.now()}@x.com`, password: "secret1", name: "T" };
  const signup = await (await post("/auth/signup", user)).json() as any;
  assert.equal(signup.user.role, "fan");
  assert.ok(((await (await post("/auth/login", user)).json()) as any).token);
  assert.ok(Array.isArray(((await (await fetch(base + "/matches/demo/balls?since=0")).json()) as any).balls));
  assert.equal((await post("/matches/demo/simulate", {})).status, 401);
  assert.equal((await post("/matches/demo/chat", { text: "hi" })).status, 401);
  server.close();
  await pool.end();
});
