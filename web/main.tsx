import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { scoreboard } from "../src/cricket.ts";
import { api } from "./api";
import { useLive } from "./live";
import "./style.css";

const chip = (b: any) => (
  <span className={"chip" + (b.wicket ? " w" : b.runs >= 4 ? " b" : "")}>
    {b.wicket ? "W" : b.extra === "wide" ? "Wd" : b.extra === "noball" ? "Nb" : b.runs}
  </span>
);

// Runs an action, showing a busy state and any error.
function useAction() {
  const [busy, setBusy] = useState(false), [note, setNote] = useState("");
  const run = async (job: () => Promise<unknown>) => {
    setBusy(true); setNote("");
    try { await job(); } catch (e) { setNote((e as Error).message); }
    setBusy(false);
  };
  return { busy, note, setNote, run };
}

function Login({ done }: { done: (name: string) => void }) {
  const [isNew, setNew] = useState(false);
  const { busy, note, run } = useAction();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      const { token, user } = await api(isNew ? "/auth/signup" : "/auth/login", body);
      localStorage.setItem("token", token); localStorage.setItem("name", user.name); done(user.name);
    });
  };
  return (<>
    <h2>{isNew ? "Create your account" : "Log in to play"}</h2>
    <form className="stack" onSubmit={submit}>
      {isNew && <label>Name<input name="name" required autoComplete="name" /></label>}
      <label>Email<input name="email" type="email" required autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required minLength={6} autoComplete={isNew ? "new-password" : "current-password"} /></label>
      <button disabled={busy}>{busy ? "Please wait…" : isNew ? "Sign up" : "Log in"}</button>
    </form>
    <p role="alert" className="err">{note}</p>
    <button className="link" onClick={() => setNew(!isNew)}>{isNew ? "I already have an account" : "Create an account"}</button>
  </>);
}

function TextBox({ label, button, send }: { label: string; button: string; send: (text: string) => Promise<unknown> }) {
  const [text, setText] = useState("");
  const { busy, note, run } = useAction();
  return (<>
    <form onSubmit={e => { e.preventDefault(); run(async () => { await send(text); setText(""); }); }}>
      <input aria-label={label} placeholder={label} value={text} onChange={e => setText(e.target.value)} required maxLength={200} />
      <button disabled={busy}>{busy ? "…" : button}</button>
    </form>
    <p role="alert" className="err">{note}</p>
  </>);
}

function Predict({ user, overKey }: { user: string | null; overKey: string }) {
  const [next, setNext] = useState<any>(null), [leaders, setLeaders] = useState<any[] | null>(null);
  const { busy, note, setNote, run } = useAction();
  useEffect(() => {
    setNote("");
    run(async () => {
      setNext((await api("/matches")).matches[0].nextOver);
      setLeaders((await api("/matches/demo/leaderboard")).leaderboard);
    });
  }, [overKey]);
  return (<>
    {user && next && <>
      <h2>Runs in over {next.over}, innings {next.innings}?</h2>
      <form>{["0-5", "6-10", "11+"].map(bucket => (
        <button type="button" key={bucket} disabled={busy} onClick={() => run(async () => {
          await api("/matches/demo/predictions", { innings: next.innings, over: next.over, bucket });
          setNote(`Saved: ${bucket} runs.`);
        })}>{bucket}</button>))}
      </form>
      <p role="status">{note}</p>
    </>}
    <h2>Leaderboard</h2>
    {!leaders ? <p>Loading…</p> : !leaders.length ? <p>No predictions yet. Be the first.</p> :
      <ul>{leaders.map((l, i) => <li key={l.userId}><b>{i + 1}</b><span>{l.name}</span><b style={{ marginLeft: "auto" }}>{l.points}</b></li>)}</ul>}
  </>);
}

function App() {
  const { balls, chat, online } = useLive();
  const [tab, setTab] = useState("Live");
  const [user, setUser] = useState(localStorage.getItem("name"));
  const [answer, setAnswer] = useState("");
  const s = scoreboard(balls), last = balls.at(-1);
  const thisOver = balls.filter(b => b.innings === last?.innings && b.over === last?.over);
  const login = <Login done={setUser} />;
  return (<main>
    <header>
      <h1>Krikbuzz Live {user && <button className="link" onClick={() => { localStorage.clear(); setUser(null); }}>Log out</button>}</h1>
      <div className="score">{s.runs}/{s.wickets}<small>{s.overs} overs</small></div>
      <div>Innings {s.innings}, run rate {s.runRate}{s.target !== null && `, target ${s.target}`}</div>
      <div className="over" aria-label="This over">{thisOver.map(b => <span key={b.seq}>{chip(b)}</span>)}</div>
      {!online && <p className="err" role="status">{balls.length ? "Reconnecting…" : "Connecting…"}</p>}
    </header>
    <nav>{["Live", "Predict", "Chat", "Ask"].map(t => <button key={t} aria-current={tab === t ? "page" : undefined} onClick={() => setTab(t)}>{t}</button>)}</nav>
    <section>
      {tab === "Live" && (!balls.length ? <p>Waiting for the next ball…</p> :
        <ul>{[...balls].reverse().slice(0, 30).map(b => <li key={b.seq}>{chip(b)}<span><b>{b.innings}: {b.over}.{b.ball}</b> {b.commentary ?? `${b.bowler} to ${b.batter}`}</span></li>)}</ul>)}
      {tab === "Predict" && <><Predict user={user} overKey={`${last?.cycle}-${last?.innings}-${last?.over}`} />{!user && login}</>}
      {tab === "Chat" && <>
        {user ? <TextBox label="Say something" button="Send" send={text => api("/matches/demo/chat", { text })} /> : login}
        {!chat.length ? <p>No messages yet.</p> : <ul>{[...chat].reverse().map(m => <li key={m.id}><b>{m.name}</b><span>{m.text}</span></li>)}</ul>}
      </>}
      {tab === "Ask" && (user ? <>
        <h2>Ask the match</h2>
        <TextBox label="Who is the top scorer?" button="Ask" send={async question => setAnswer((await api("/matches/demo/ask", { question })).answer)} />
        <p role="status">{answer}</p>
      </> : login)}
    </section>
  </main>);
}

createRoot(document.getElementById("root")!).render(<App />);
