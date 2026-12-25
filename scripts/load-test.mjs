// Usage: node scripts/load-test.mjs https://your-app.onrender.com
import WebSocket from "ws";
const url = (process.argv[2] ?? "http://localhost:3000").replace(/^http/, "ws").replace(/\/$/, "");
const N = 50, seen = new Map();
const clients = Array.from({ length: N }, () => {
  const ws = new WebSocket(`${url}/ws?matchId=demo`);
  ws.on("message", d => {
    const m = JSON.parse(d);
    if (m.type === "ball") seen.set(m.seq, [...(seen.get(m.seq) ?? []), Date.now()]);
  });
  ws.on("error", e => console.log("client error:", e.message));
  return ws;
});
setTimeout(() => {
  const all = [...seen.keys()].sort((a, b) => a - b).slice(1, -1); // ignore the edges
  const full = all.filter(s => seen.get(s).length === N);
  const spread = full.map(s => Math.max(...seen.get(s)) - Math.min(...seen.get(s)));
  console.log(`balls checked: ${all.length}, reached all ${N} clients: ${full.length}`);
  console.log(`worst gap between first and last client: ${spread.length ? Math.max(...spread) + " ms" : "n/a"}`);
  clients.forEach(ws => ws.close());
}, 30_000);
