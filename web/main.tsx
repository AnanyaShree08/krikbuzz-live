import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { scoreboard } from "../src/cricket";
import { card } from "../src/stats";
import { Account } from "./account";
import { Score, Feed, Scorecard, Charts } from "./Match";
import { Predict, Conversation } from "./Engage";
import { useLive } from "./live";
import "./style.css";
function App() {
  const live = useLive(),
    { balls, online, recap } = live;
  const [tab, setTab] = useState("Live"),
    [side, setSide] = useState("Predict"),
    [user, setUser] = useState(localStorage.getItem("name"));
  const s = scoreboard(balls),
    last = balls.at(-1);
  useEffect(() => {
    const latest = balls.at(-1);
    if (!latest) return;
    try {
      localStorage.setItem(
        "demo-scorecard",
        JSON.stringify({
          ...scoreboard(balls),
          seq: latest.seq,
          commentary: latest.commentary,
          savedAt: Date.now(),
        }),
      );
    } catch {
      /* Private browsing and storage quotas can disable offline saving. */
    }
  }, [balls]);
  const overKey = `${last?.cycle}-${last?.innings}-${last?.over}-${Math.floor(s.legal / 6)}-${Boolean(last?.inningsSummary)}`;

  const stats = card(balls.filter((b) => b.innings === s.innings));
  return (
    <>
      <header>
        <div className="wrap row">
          <h1>
            <img src="/cricket-192.png" alt="" />
            Krikbuzz <em>Live</em>
          </h1>
          <span role="status">{online ? "● Live" : navigator.onLine ? "Reconnecting…" : "Offline"}</span>
          <Account user={user} change={setUser} />
        </div>
      </header>
      <main className="wrap">
        <div className="row context">
          <b>Five-over series</b>
          <small>DEMO · MATCH {last?.cycle ?? "…"}</small>
        </div>
        <Score balls={balls} />
        <div className="layout">
          <div className="panel">
            <nav>
              {["Live", "Scorecard", "Insights"].map((t) => (
                <button key={t} aria-current={tab === t ? "page" : undefined} onClick={() => setTab(t)}>
                  {t}
                </button>
              ))}
            </nav>
            <div className="row">
              <small>Stand {stats.partnership} runs</small>
              <small>Last wicket · {stats.falls.at(-1) ?? "None"}</small>
            </div>
            {tab === "Live" ? (
              <>
                {recap && (
                  <details className="recap">
                    <summary>
                      Match {recap.cycle} · Innings {recap.summary.innings} recap
                    </summary>
                    {recap.summary.highlights.map((h) => (
                      <p key={h}>{h}</p>
                    ))}
                  </details>
                )}
                <Feed key={last?.cycle} balls={balls} />
              </>
            ) : tab === "Scorecard" ? (
              <Scorecard balls={balls} />
            ) : (
              <Charts balls={balls} />
            )}
          </div>
          <aside className="panel" id="play">
            <nav>
              {["Predict", "Chat", "Ask"].map((t) => (
                <button key={t} aria-current={side === t ? "page" : undefined} onClick={() => setSide(t)}>
                  {t}
                </button>
              ))}
            </nav>
            <div hidden={side !== "Predict"}>
              <Predict key={user} user={user} refresh={overKey + online} />
            </div>
            {user
              ? ["Chat", "Ask"].map((t) => (
                  <div key={t} hidden={side !== t}>
                    <Conversation active={side === t} ask={t === "Ask"} live={live} />
                  </div>
                ))
              : side !== "Predict" && <p>Log in above to join in.</p>}
          </aside>
        </div>
        <footer>
          {["Match", "Predict", "Chat", "Ask"].map((t) => (
            <button
              key={t}
              onClick={() => {
                if (t === "Match") window.scrollTo(0, 0);
                else {
                  setSide(t);
                  document.getElementById("play")?.scrollIntoView();
                }
              }}
            >
              {t}
            </button>
          ))}
        </footer>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
