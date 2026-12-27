import { useState, useEffect } from "react";
import type { BallMessage } from "../src/balls";
import { card, situation, total, sides, insights } from "../src/stats";
import { crease, OVERS } from "../src/simulator";
import { deliveryLabel, scoreboard, type Ball } from "../src/cricket";
type Props = { balls: BallMessage[] };
function Chip({ b }: { b: Ball }) {
  return (
    <i className={b.wicket ? "w" : b.extra ? "extra" : b.runs === 6 ? "six" : b.runs === 4 ? "four" : ""}>
      {b.wicket ? "W" : b.extra === "wide" ? "Wd" : b.extra ? "Nb+" + b.runs : b.runs}
    </i>
  );
}
export function Score({ balls }: Props) {
  const s = situation(balls),
    last = balls.at(-1),
    current = balls.filter((b) => b.innings === s.innings);
  const stats = card(current),
    pair = crease(current, s.innings),
    bowler = stats.bowlers.at(-1);
  const over = current.filter((b) => b.over === last?.over);
  return (
    <section className="score">
      <div className="row">
        <div>
          <small>INNINGS {s.innings} · BATTING</small>
          <h2>
            <b className="crest">{s.innings === 1 ? "♣" : "≈"}</b>
            {sides[s.innings - 1]}
          </h2>
          <strong>
            {s.runs}/{s.wickets}
          </strong>{" "}
          <span>
            {s.overs} / {OVERS} ov
          </span>
        </div>
        <div className="opponent">
          <small>BOWLING</small>
          <h2>
            <b className="crest">{s.innings === 2 ? "♠" : "≈"}</b>
            {sides[2 - s.innings]}
          </h2>
          <p>
            CRR {s.runRate.toFixed(2)} {s.required !== null && " · RRR " + s.required.toFixed(2)}
          </p>
        </div>
      </div>
      <div className="chase">
        {s.result ||
          (s.need !== null
            ? "Target " + s.target + " · " + s.need + " needed off " + s.left + " balls"
            : s.done
              ? "Target " + (s.runs + 1)
              : "Partnership " + stats.partnership + " runs")}
      </div>
      <div className="chips">
        <small>OVER {last?.over ?? 1}</small>
        {over.map((b) => (
          <Chip key={b.seq} b={b} />
        ))}
        <b>{total(over)} runs</b>
      </div>
      <div className="players">
        {!s.done && (
          <span>
            {pair.striker} * · {pair.partner}
          </span>
        )}
        <span>
          {bowler && bowler.name + " " + bowler.wickets + "/" + bowler.runs + " (" + bowler.overs + ")"}
        </span>
      </div>
    </section>
  );
}
export function Feed({ balls }: Props) {
  const [filter, setFilter] = useState("All"),
    [until, setUntil] = useState<number | null>(null);
  const last = balls.at(-1);
  useEffect(() => {
    const scroll = () => {
      if (window.scrollY > 180) setUntil((old) => old ?? last?.seq ?? null);
      else setUntil(null);
    };
    window.addEventListener("scroll", scroll);
    return () => window.removeEventListener("scroll", scroll);
  }, [last]);
  return (
    <>
      <div className="row">
        <h2>Commentary</h2>
        <select aria-label="Filter commentary" value={filter} onChange={(e) => setFilter(e.target.value)}>
          {["All", "Wickets", "Boundaries"].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </div>
      {last?.commentarySource && (
        <details className="call-details">
          <summary>How was the latest ball called?</summary>#{last.seq} · {last.commentarySource} ·{" "}
          {last.commentaryModel} · {last.runs} bat runs + {last.extraRuns} extras
        </details>
      )}
      {until && last && last.seq > until && (
        <button
          className="jump"
          onClick={() => {
            setUntil(null);
            window.scrollTo(0, 0);
          }}
        >
          {last.seq - until} new deliveries ↑
        </button>
      )}
      <ul aria-label="Ball-by-ball commentary">
        {balls
          .filter(
            (b) =>
              (!until || b.seq <= until) &&
              (filter === "All" || (filter === "Wickets" ? b.wicket : b.runs >= 4)),
          )
          .reverse()
          .map((b) => (
            <li key={b.seq}>
              {((!b.extra && b.ball === 6) || b.inningsSummary) && (
                <h4>
                  End of over {b.over} ·{" "}
                  {total(balls.filter((x) => x.innings === b.innings && x.over === b.over))} runs
                </h4>
              )}
              <div className="delivery">
                <small>
                  {b.innings} · {deliveryLabel(b)}
                </small>
                <Chip b={b} />
                <span>{b.commentary}</span>
              </div>
            </li>
          ))}
      </ul>
    </>
  );
}
export function Scorecard({ balls }: Props) {
  return (
    <>
      {[1, 2].map((n) => {
        const sample = balls.filter((b) => b.innings === n),
          s = scoreboard(sample),
          data = card(sample);
        return (
          <article key={n}>
            <h2>
              {sides[n - 1]} ·{" "}
              {sample.length ? s.runs + "/" + s.wickets + " (" + s.overs + ")" : "Yet to bat"}
            </h2>
            {!!sample.length && (
              <>
                <table>
                  <thead>
                    <tr>
                      {["Batting", "R", "B", "4", "6", "SR"].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.batters.map((b) => (
                      <tr key={b.name}>
                        <td>
                          {b.name}
                          <small>{b.out ? "out" : "not out"}</small>
                        </td>
                        <td>{b.runs}</td>
                        <td>{b.count}</td>
                        <td>{b.fours}</td>
                        <td>{b.sixes}</td>
                        <td>{b.rate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p>
                  Extras {data.extras} · Partnerships {data.stands.join(" / ")}
                </p>
                <p>Fall of wickets · {data.falls.join(", ") || "None"}</p>
                <table>
                  <thead>
                    <tr>
                      {["Bowling", "Ov", "R", "W", "Econ"].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.bowlers.map((b) => (
                      <tr key={b.name}>
                        <td>{b.name}</td>
                        <td>{b.overs}</td>
                        <td>{b.runs}</td>
                        <td>{b.wickets}</td>
                        <td>{b.legal ? b.runRate : "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </article>
        );
      })}
    </>
  );
}
export function Charts({ balls }: Props) {
  const series = [1, 2].map((n) => balls.filter((b) => b.innings === n)),
    s = situation(balls),
    current = series[s.innings - 1],
    data = card(current);
  return (
    <>
      <h2>Match insights</h2>
      {insights(current).map((t) => (
        <p key={t}>{t}</p>
      ))}
      {s.need !== null && s.left > 0 && (
        <p>
          To keep pace, aim for {Math.ceil((s.need * Math.min(6, s.left)) / s.left)} runs over the next{" "}
          {Math.min(6, s.left)} legal balls.
        </p>
      )}
      {(["runs", "runRate"] as const).map((metric) => {
        const points = series.map((list) =>
          list.map((b, i) => ({ ...scoreboard(list.slice(0, i + 1)), wicket: b.wicket })),
        );
        const max = Math.ceil(Math.max(1, ...points.flat().map((p) => p[metric])));
        return (
          <article key={metric}>
            <h3>{metric === "runs" ? "Cumulative runs" : "Run rate"} · by legal ball</h3>
            <svg viewBox="0 0 360 125" role="img" aria-label={metric + " by legal ball"}>
              {points.map((list, i) => {
                const coords = list.map((p) => [24 + p.legal * 10, 100 - (90 * p[metric]) / max]);
                return (
                  <g key={i}>
                    <polyline
                      fill="none"
                      stroke={i ? "#b56000" : "#087854"}
                      strokeWidth="2.5"
                      points={"24,100 " + coords.map((p) => p.join(",")).join(" ")}
                    />
                    {list.map(
                      (p, j) =>
                        p.wicket && (
                          <circle key={j} fill="#ca3746" cx={coords[j][0]} cy={coords[j][1]} r="4" />
                        ),
                    )}
                  </g>
                );
              })}
              <text y="11">{Math.ceil(max)}</text>
              {[0, 6, 12, 18, 24, 30].map((x) => (
                <text key={x} y="118" x={22 + x * 10}>
                  {x}
                </text>
              ))}
            </svg>
            <small>Green · Forest XI　 Amber · Coastal XI　 Red · Wicket</small>
          </article>
        );
      })}
      <h3>Runs per over · Innings {s.innings}</h3>
      {data.overs.map((o) => (
        <label key={o.over}>
          Over {o.over} <meter max={Math.max(1, ...data.overs.map((x) => x.runs))} value={o.runs} /> {o.runs}
        </label>
      ))}
      <h3>Batting contributions</h3>
      {data.batters.map((b) => (
        <label key={b.name}>
          {b.name} <meter max={Math.max(1, s.runs)} value={b.runs} /> {b.runs}
        </label>
      ))}
    </>
  );
}
