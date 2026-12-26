import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { scoreboard, type Ball } from "../src/cricket.ts";
import { api } from "./api";
import { useLive } from "./live";
import "./style.css";

function chip(ball: Ball) {
  const label = ball.wicket ? "Wicket" : ball.extra === "wide" ? "Wide" : ball.extra === "noball" ? "No-ball" : `${ball.runs} ${ball.runs === 1 ? "run" : "runs"}`;
  return <span role="img" aria-label={label} className={"chip" + (ball.wicket ? " w" : ball.runs >= 4 ? " b" : "")}>
    {ball.wicket ? "W" : ball.extra === "wide" ? "Wd" : ball.extra === "noball" ? "Nb" : ball.runs}
  </span>;
}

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

function TextBox({ label, button, send, maxLength = 200 }: { label: string; button: string; send: (text: string) => Promise<unknown>; maxLength?: number }) {
  const [text, setText] = useState("");
  const { busy, note, run } = useAction();
  return (<>
    <form onSubmit={e => { e.preventDefault(); run(async () => { await send(text); setText(""); }); }}>
      <input aria-label={label} placeholder={label} value={text} onChange={e => setText(e.target.value)} required maxLength={maxLength} />
      <button disabled={busy}>{busy ? "…" : button}</button>
    </form>
    <p role="alert" className="err">{note}</p>
  </>);
}

type NextOver = { cycle: number; innings: number; over: number };
type Leader = { userId: number; name: string; points: number };

function Predict({ user, overKey }: { user: string | null; overKey: string }) {
  const [next, setNext] = useState<NextOver | null>(null), [leaders, setLeaders] = useState<Leader[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [submitted, setSubmitted] = useState<{ key: string; bucket: string } | null>(null);
  const { busy, note, setNote, run } = useAction();
  const key = next && `${next.cycle}-${next.innings}-${next.over}`;
  const saved = submitted?.key === key ? submitted?.bucket : null;
  useEffect(() => {
    let active = true;
    setNote("");
    setLoadError("");
    Promise.all([api("/matches"), api("/matches/demo/leaderboard")]).then(([{ matches }, { leaderboard }]) => {
      if (!active) return;
      const demo = (matches as { id: string; nextOver: NextOver }[]).find(match => match.id === "demo");
      setNext(demo?.nextOver ?? null);
      setLeaders(leaderboard);
    }).catch((error: Error) => { if (active) setLoadError(error.message); });
    return () => { active = false; };
  }, [overKey, retry]);
  return (<>
    {loadError && <p role="alert" className="err">{loadError} <button className="link" onClick={() => setRetry(value => value + 1)}>Retry</button></p>}
    {user && next && <>
      <h2>Runs in over {next.over}, innings {next.innings}?</h2>
      <form>{["0-5", "6-10", "11+"].map(bucket => (
        <button type="button" key={bucket} disabled={busy || Boolean(saved) || Boolean(loadError)} onClick={() => run(async () => {
          await api("/matches/demo/predictions", { ...next, bucket });
          setSubmitted({ key: `${next.cycle}-${next.innings}-${next.over}`, bucket });
        })}>{bucket}</button>))}
      </form>
      <p role="status">{saved ? `Prediction saved for ${saved} runs.` : note}</p>
    </>}
    <h2>Leaderboard</h2>
    {!leaders ? !loadError && <p role="status">Loading leaderboard…</p> : !leaders.length ? <p>No predictions yet. Be the first.</p> :
      <ul>{leaders.map((l, i) => <li key={l.userId}><b>{i + 1}</b><span>{l.name}</span><b style={{ marginLeft: "auto" }}>{l.points}</b></li>)}</ul>}
  </>);
}

function App() {
  const { balls, chat, chatStatus, online, recap } = useLive();
  const [tab, setTab] = useState("Live");
  const [user, setUser] = useState(localStorage.getItem("name"));
  const [answer, setAnswer] = useState("");
  const s = scoreboard(balls), last = balls.at(-1);
  const overKey = `${last?.cycle}-${last?.innings}-${last?.over}-${Math.floor(s.legal / 6)}-${Boolean(last?.inningsSummary)}`;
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
    <nav aria-label="Match sections">{["Live", "Predict", "Chat", "Ask"].map(t => <button key={t} aria-current={tab === t ? "page" : undefined} onClick={() => setTab(t)}>{t}</button>)}</nav>
    <section>
      {tab === "Live" && <>
        {recap && <article className="recap" aria-labelledby="recap-title">
          <h2 id="recap-title">{last && recap.cycle < last.cycle ? "Previous match · " : ""}Innings {recap.summary.innings} recap</h2>
          <ul>{recap.summary.highlights.map(highlight => <li key={highlight}>{highlight}</li>)}</ul>
        </article>}
        {!balls.length ? <p>Waiting for the next ball…</p> :
          <ul aria-label="Ball-by-ball commentary">{[...balls].reverse().slice(0, 30).map(b => <li key={b.seq}>{chip(b)}<span><b>{b.innings}: {b.over}.{b.ball}</b> {b.commentary ?? `${b.bowler} to ${b.batter}`}</span></li>)}</ul>}
      </>}
      {tab === "Predict" && <><Predict user={user} overKey={overKey} />{!user && login}</>}
      {tab === "Chat" && <>
        {user ? <TextBox label="Say something" button="Send" maxLength={300} send={text => api("/matches/demo/chat", { text })} /> : login}
        {chatStatus === "failed" && <p role="status">Chat history is unavailable right now.</p>}
        {chat.length ? <ul>{[...chat].reverse().map(m => <li key={m.id}><b>{m.name}</b><span>{m.text}</span></li>)}</ul> :
          chatStatus !== "failed" && <p role="status">{chatStatus === "loading" ? "Loading chat…" : "No messages yet."}</p>}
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
