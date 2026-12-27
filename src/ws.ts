import type { Server } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { audience, ballsSince, listeners } from "./balls.js";

export let broadcast: (matchId: string, message: object) => void = () => {};

export function attachWs(server: Server) {
  const wss = new WebSocketServer({ server, path: "/ws" });
  const clients = new Map<WebSocket, { matchId: string; replaying: boolean; latest: number }>();
  const pageSize = 128;

  listeners.push((m) => {
    const frame = JSON.stringify(m);
    for (const [ws, c] of clients) {
      if (c.matchId !== m.matchId || ws.readyState !== WebSocket.OPEN || m.seq <= c.latest) continue;
      c.latest = m.seq;
      if (ws.bufferedAmount > 1024 * 1024) ws.terminate();
      else if (!c.replaying) ws.send(frame);
    }
  });

  broadcast = (matchId, message) => {
    const frame = JSON.stringify(message);
    for (const [ws, c] of clients) {
      if (c.matchId === matchId && ws.readyState === WebSocket.OPEN) ws.send(frame);
    }
  };

  const alive = new WeakSet<WebSocket>();

  wss.on("connection", async (ws, req) => {
    alive.add(ws);
    ws.on("pong", () => alive.add(ws));
    const query = new URL(req.url ?? "", "http://localhost").searchParams;
    const matchId = query.get("matchId") ?? "demo";
    const since = query.get("since");
    if (
      !/^[\w-]{1,100}$/.test(matchId) ||
      (since !== null && (!/^\d+$/.test(since) || Number(since) > 2147483647))
    ) {
      ws.close(1008, "Invalid cursor or match");
      return;
    }
    let cursor = Number(since);
    if (!Number.isSafeInteger(cursor)) cursor = 0;
    const client = { matchId, replaying: since !== null, latest: cursor };
    clients.set(ws, client); // register BEFORE reading, so nothing is lost
    if (matchId === "demo") audience.demo++;
    ws.on("close", () => {
      clients.delete(ws);
      if (matchId === "demo") audience.demo--;
    });
    ws.on("error", () => ws.terminate());
    try {
      while (client.replaying && ws.readyState === WebSocket.OPEN) {
        const page = await ballsSince(matchId, cursor, pageSize);
        if (ws.readyState !== WebSocket.OPEN) break;
        for (const [i, ball] of page.entries()) {
          const frame = JSON.stringify(ball);
          if (i === page.length - 1) {
            await new Promise<void>((resolve, reject) =>
              ws.send(frame, (err) => (err ? reject(err) : resolve())),
            );
          } else ws.send(frame);
          cursor = ball.seq;
        }
        // A live ball committed during replay is already in Postgres. Catch up
        // through its seq before enabling live fan-out on this socket.
        if (page.length < pageSize && cursor >= client.latest) {
          client.latest = cursor;
          client.replaying = false;
        }
      }
    } catch (err) {
      console.error(err);
      ws.close(1011);
    }
  });

  // A client that did not answer the last ping is gone: drop it.
  const timer = setInterval(
    () =>
      wss.clients.forEach((ws) => {
        if (!alive.has(ws)) return ws.terminate();
        alive.delete(ws);
        ws.ping();
      }),
    30_000,
  ).unref();
  server.once("close", () => clearInterval(timer));
}
