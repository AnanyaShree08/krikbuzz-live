import type { Server } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { audience, ballsSince, commentaryListeners, listeners, type BallMessage } from "./balls.js";

export let broadcast: (matchId: string, message: object) => void = () => {};

export function attachWs(server: Server) {
  const wss = new WebSocketServer({ server, path: "/ws" });
  const clients = new Map<WebSocket, { matchId: string; waiting: BallMessage[] | null }>();
  const send = (ws: WebSocket, m: BallMessage) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  };

  listeners.push(m => {
    for (const [ws, c] of clients) {
      if (c.matchId !== m.matchId) continue;
      if (c.waiting) c.waiting.push(m); // still replaying: hold live balls
      else send(ws, m);
    }
  });

  broadcast = (matchId, message) => {
    for (const [ws, c] of clients) {
      if (c.matchId === matchId && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
    }
  };

  audience.count = () => clients.size;
  commentaryListeners.push((matchId, seq, text) => broadcast(matchId, { type: "commentary", matchId, seq, text }));

  const alive = new WeakSet<WebSocket>();

  wss.on("connection", async (ws, req) => {
    alive.add(ws);
    ws.on("pong", () => alive.add(ws));
    const query = new URL(req.url ?? "", "http://localhost").searchParams;
    const matchId = query.get("matchId") ?? "demo";
    const since = query.get("since");
    const client = { matchId, waiting: [] as BallMessage[] | null };
    clients.set(ws, client);           // register BEFORE reading, so nothing is lost
    ws.on("close", () => clients.delete(ws));
    ws.on("error", () => ws.terminate());
    try {
      let last = 0;
      if (since !== null) {
        for (const m of await ballsSince(matchId, Number(since) || 0)) { send(ws, m); last = m.seq; }
      }
      for (const m of client.waiting ?? []) if (m.seq > last) send(ws, m); // skip duplicates
      client.waiting = null;
    } catch (err) {
      console.error(err);
      ws.close(1011);
    }
  });

  // A client that did not answer the last ping is gone: drop it.
  setInterval(() => wss.clients.forEach(ws => {
    if (!alive.has(ws)) return ws.terminate();
    alive.delete(ws);
    ws.ping();
  }), 30_000).unref();
}
