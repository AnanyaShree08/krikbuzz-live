import { useEffect, useState } from "react";
import type { BallMessage } from "../src/balls.ts";
import type { InningsSummary } from "../src/summary.ts";
import { api } from "./api";

type ChatMessage = { id: number; userId: number; createdAt: string; name: string; text: string };
type Recap = { cycle: number; seq: number; summary: InningsSummary };
type ChatStatus = "loading" | "ready" | "failed";

// Loads the current match, then listens. After a drop it asks only for what it missed.
export function useLive() {
  const [balls, setBalls] = useState<BallMessage[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [chatStatus, setChatStatus] = useState<ChatStatus>("loading");
  const [recap, setRecap] = useState<Recap | null>(null);
  const [online, setOnline] = useState(false);

  useEffect(() => {
    let ws: WebSocket,
      timer: number,
      watchdog: number,
      stopped = false,
      last = -1;
    const addChat = (list: ChatMessage[]) =>
      setChat((old) =>
        [...new Map([...old, ...list].map((m) => [m.id, m])).values()].sort((a, b) => a.id - b.id).slice(-50),
      );
    let attempts = 0;
    const retry = () => {
      if (!stopped)
        timer = window.setTimeout(connect, Math.min(15000, 500 * 2 ** attempts++) + Math.random() * 400);
    };
    async function connect() {
      try {
        if (last < 0) {
          const { matches } = (await api("/matches")) as {
            matches: { id: string; since: number; recap: Recap | null }[];
          };
          const demo = matches.find((m) => m.id === "demo");
          if (!demo) return retry();
          last = demo.since;
          setRecap(demo.recap);
        }
      } catch {
        return retry();
      }
      if (stopped) return;
      ws = new WebSocket(
        `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?matchId=demo&since=${last}`,
      );
      const socket = ws;
      // Balls arrive every few seconds, so 10 silent seconds means the line is dead.
      const watch = () => {
        clearTimeout(watchdog);
        watchdog = window.setTimeout(() => {
          socket.onclose = socket.onmessage = null;
          socket.close();
          setOnline(false);
          retry();
        }, 10_000);
      };
      watch();
      ws.onopen = () => {
        setOnline(true);
        // Subscribe before fetching history so a chat message can't fall between the two.
        api("/matches/demo/chat")
          .then(({ messages }) => {
            if (stopped || ws !== socket) return;
            addChat(messages);
            setChatStatus("ready");
          })
          .catch(() => {
            if (!stopped && ws === socket) setChatStatus("failed");
          });
      };
      ws.onclose = () => {
        clearTimeout(watchdog);
        setOnline(false);
        retry();
      };
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data) as BallMessage | (ChatMessage & { type: "chat" });
        if (m.type === "chat") addChat([m]);
        if (m.type === "ball" && m.seq > last) {
          if (m.seq !== last + 1) {
            socket.onmessage = null;
            socket.close();
            return;
          }
          attempts = 0;
          watch();
          last = m.seq;
          const summary = m.inningsSummary;
          if (summary)
            setRecap((previous) =>
              previous && previous.seq >= m.seq ? previous : { cycle: m.cycle, seq: m.seq, summary },
            );
          setBalls((old) => [...old.filter((b) => b.cycle === m.cycle), m]); // a new match clears the old one
        }
      };
    }
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(watchdog);
      ws?.close();
    };
  }, []);
  return { balls, chat, chatStatus, online, recap };
}
