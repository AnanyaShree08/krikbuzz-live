import { useState, useEffect } from "react";
import { api } from "./api";
import type { useLive } from "./live";
type PickRow = {
  cycle: number;
  innings: number;
  over: number;
  bucket: string;
  points: number | null;
  actual: number | null;
  voided: boolean;
};
type Next = Pick<PickRow, "cycle" | "innings" | "over">;
type Leader = { userId: number; name: string; points: number };
export function Predict({ refresh, user }: { refresh: string; user: string | null }) {
  const [next, setNext] = useState<Next>(),
    [history, setHistory] = useState<PickRow[]>([]),
    [leaders, setLeaders] = useState<Leader[]>([]),
    [scope, setScope] = useState("all"),
    [note, setNote] = useState(""),
    [version, bump] = useState(0),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.all([
      api("/matches"),
      api("/matches/demo/leaderboard?scope=" + scope),
      user ? api("/matches/demo/predictions") : Promise.resolve({ predictions: [] }),
    ])
      .then(([list, board, mine]) => {
        if (active) {
          setNext(list.matches.find((m: { id: string }) => m.id === "demo").nextOver);
          setHistory(mine.predictions);
          setLeaders(board.leaderboard);
          setNote("");
        }
      })
      .catch((e) => {
        if (active) setNote(e.message);
      });
    return () => {
      active = false;
    };
  }, [refresh, scope, user, version]);
  const saved = history.find(
    (p) => p.cycle === next?.cycle && p.innings === next.innings && p.over === next.over,
  );
  const settled = history.filter((p) => p.points !== null);
  async function pick(bucket: string) {
    setBusy(true);
    try {
      await api("/matches/demo/predictions", { ...next, bucket });
      bump((n) => n + 1);
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h2>Predict the over</h2>
      {next && (
        <>
          <p>
            Match {next.cycle} · Innings {next.innings} · Over {next.over}
          </p>
          <div className="choices">
            {["0-5", "6-10", "11+"].map((bucket) => (
              <button
                key={bucket}
                aria-pressed={saved?.bucket === bucket}
                disabled={!user || busy || !!saved}
                onClick={() => pick(bucket)}
              >
                {bucket}
              </button>
            ))}
          </div>
          <p>
            {!user
              ? "Log in to predict."
              : saved
                ? "Saved · " + saved.bucket + " runs"
                : "Closes at the first delivery of over " + next.over + "."}
          </p>
        </>
      )}
      <small>Exact +10 · Adjacent +3 · Other 0</small>
      <p role="status">{note}</p>
      {user && !!history.length && (
        <details>
          <summary>
            Last 50 picks ·{" "}
            {settled.length
              ? Math.round((100 * settled.filter((p) => p.points === 10).length) / settled.length) +
                "% correct"
              : "Awaiting results"}
          </summary>
          {history.map((p) => (
            <p key={[p.cycle, p.innings, p.over].join("-")}>
              #{p.cycle} · {p.innings}/{p.over} · {p.bucket} →{" "}
              {p.voided
                ? "Over cancelled"
                : p.points === null
                  ? "Pending"
                  : (p.actual ?? "–") + " runs · +" + p.points}
            </p>
          ))}
        </details>
      )}
      <div className="row">
        <h2>Leaderboard</h2>
        <select aria-label="Rankings" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">All time</option>
          <option value="current">This match</option>
        </select>
      </div>
      {!leaders.length && <p>No picks yet.</p>}
      {leaders.map((l, i) => (
        <div
          key={l.userId}
          className={"rank " + (String(l.userId) === localStorage.getItem("uid") ? "mine" : "")}
        >
          <small>{i + 1}</small>
          <b>{l.name}</b>
          <strong>{l.points} pts</strong>
        </div>
      ))}
    </>
  );
}
export function Conversation({ ask, live }: { ask: boolean; live: ReturnType<typeof useLive> }) {
  const [text, setText] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [answers, setAnswers] = useState<{ question: string; answer: string; cycle: number }[]>([]);
  async function send(value: string) {
    if (!value.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api(
        "/matches/demo/" + (ask ? "ask" : "chat"),
        ask ? { question: value } : { text: value },
      );
      if (ask) setAnswers((old) => [{ ...result, question: value }, ...old]);
      setText("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h2>{ask ? "Ask the match" : "Fan chat"}</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        <input
          aria-label={ask ? "Question" : "Message"}
          placeholder={ask ? "Ask about the score…" : "Join the conversation…"}
          maxLength={ask ? 200 : 300}
          value={text}
          onChange={(e) => setText(e.target.value)}
          required
        />
        <button disabled={busy}>{busy ? "…" : ask ? "Ask" : "Send"}</button>
      </form>
      <p role="alert">{error}</p>
      {ask ? (
        <>
          {[
            "Who is the top scorer?",
            "How many sixes were hit?",
            "What happened in the last 12 deliveries?",
            "Runs in the last over?",
            "Who won the previous match?",
            "Explain the momentum",
          ].map((q) => (
            <button key={q} className="light" disabled={busy} onClick={() => send(q)}>
              {q}
            </button>
          ))}
          <div aria-live="polite">
            {answers.map((a, i) => (
              <article key={i}>
                <small>Match {a.cycle}</small>
                <p className="bubble">{a.question}</p>
                {a.answer}
              </article>
            ))}
          </div>
        </>
      ) : (
        <>
          {!live.chat.length && (
            <p>{live.chatStatus === "ready" ? "Start the conversation" : live.chatStatus}</p>
          )}
          {[...live.chat].reverse().map((m) => (
            <article key={m.id} className={String(m.userId) === localStorage.getItem("uid") ? "mine" : ""}>
              <i>{m.name[0]}</i> <b>{m.name}</b> <small>{new Date(m.createdAt).toLocaleTimeString()}</small>
              <p>{m.text}</p>
            </article>
          ))}
        </>
      )}
    </>
  );
}
