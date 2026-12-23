import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../src/app.js";

test("GET /api/health matches the contract", async () => {
  const server = app.listen(0);
  const { port } = server.address() as { port: number };
  const res = await fetch(`http://localhost:${port}/api/health`);
  assert.deepEqual(await res.json(), { status: "ok" });
  server.close();
});
