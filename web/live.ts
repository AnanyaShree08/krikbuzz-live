import { useEffect, useState } from "react";
import { api } from "./api";

// Loads the current match, then listens. After a drop it asks only for what it missed.
export function useLive() {
  const [balls, setBalls] = useState<any[]>([]);
  const [chat, setChat] = useState<any[]>([]);
  const [online, setOnline] = useState(false);

  useEffect(() => {
    let ws: WebSocket, timer: number, watchdog: number, stopped = false, last = -1;
    const addChat = (list: any[]) => setChat(old => [...new Map([...old, ...list].map(m => [m.id, m])).values()].sort((a, b) => a.id - b.id).slice(-50));
    const retry = () => { if (!stopped) timer = window.setTimeout(connect, 1500); };
    async function connect() {
      try {
        if (last < 0) last = (await api("/matches")).matches.find((m: any) => m.id === "demo").since;
        addChat((await api("/matches/demo/chat")).messages);
      } catch { return retry(); }
      if (stopped) return;
      ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?matchId=demo&since=${last}`);
      const socket = ws;
      // Balls arrive every few seconds, so 10 silent seconds means the line is dead.
      const watch = () => {
        clearTimeout(watchdog);
        watchdog = window.setTimeout(() => {
          socket.onclose = socket.onmessage = null;
          socket.close(); setOnline(false); retry();
        }, 10_000);
      };
      watch();
      ws.onopen = () => setOnline(true);
      ws.onclose = () => { clearTimeout(watchdog); setOnline(false); retry(); };
      ws.onmessage = e => {
        watch();
        const m = JSON.parse(e.data);
        if (m.type === "chat") addChat([m]);
        if (m.type === "commentary") setBalls(old => old.map(b => (b.seq === m.seq ? { ...b, commentary: m.text } : b)));
        if (m.type === "ball" && m.seq > last) {
          last = m.seq;
          setBalls(old => [...old.filter(b => b.cycle === m.cycle), m]); // a new match clears the old one
        }
      };
    }
    connect();
    return () => { stopped = true; clearTimeout(timer); clearTimeout(watchdog); ws?.close(); };
  }, []);
  return { balls, chat, online };
}
