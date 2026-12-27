import { scoreboard, type Ball } from "./cricket.js";
import { OVERS, inningsOver } from "./simulator.js";
export const sides = ["Forest XI", "Coastal XI"];
export function situation(balls: Ball[]) {
  const s = scoreboard(balls),
    done = inningsOver(balls),
    left = done ? 0 : OVERS * 6 - s.legal;
  const need = s.target === null ? null : Math.max(0, s.target - s.runs);
  const required = need !== null && left ? +((need * 6) / left).toFixed(2) : null;
  let result = "";
  if (done && need !== null) {
    const wickets = 10 - s.wickets;
    result =
      need === 0
        ? "Coastal XI won by " + wickets + " wicket" + (wickets === 1 ? "" : "s")
        : need === 1
          ? "Match tied"
          : "Forest XI won by " + (need - 1) + " run" + (need === 2 ? "" : "s");
  }
  return { ...s, done, left, need, required, result };
}
export const total = (balls: Ball[]) => balls.reduce((sum, b) => sum + b.runs + b.extraRuns, 0);
export function card(balls: Ball[]) {
  const batters = [...new Set(balls.map((b) => b.batter))].map((name) => {
    const faced = balls.filter((b) => b.batter === name);
    const runs = faced.reduce((n, b) => n + b.runs, 0),
      count = faced.filter((b) => b.extra !== "wide").length;
    return {
      name,
      runs,
      count,
      fours: faced.filter((b) => b.runs === 4).length,
      sixes: faced.filter((b) => b.runs === 6).length,
      rate: count ? ((100 * runs) / count).toFixed(1) : "–",
      out: faced.some((b) => b.wicket),
    };
  });
  const bowlers = [...new Set(balls.map((b) => b.bowler))].map((name) => {
    const spell = balls.filter((b) => b.bowler === name),
      s = scoreboard(spell);
    return { name, ...s };
  });
  let runs = 0,
    start = 0;
  const falls: string[] = [],
    stands: number[] = [];
  for (const b of balls) {
    runs += b.runs + b.extraRuns;
    if (b.wicket) {
      falls.push(b.batter + " " + runs + "/" + (falls.length + 1));
      stands.push(runs - start);
      start = runs;
    }
  }
  if (!balls.at(-1)?.wicket) stands.push(runs - start);
  const overs = [...new Set(balls.map((b) => b.over))].map((over) => ({
    over,
    runs: total(balls.filter((b) => b.over === over)),
  }));
  return {
    batters,
    bowlers,
    falls,
    stands,
    overs,
    extras: balls.reduce((n, b) => n + b.extraRuns, 0),
    partnership: runs - start,
  };
}
export function insights(balls: Ball[]) {
  if (!balls.length) return [];
  const { overs, batters, bowlers } = card(balls);
  const best = overs.sort((a, b) => b.runs - a.runs)[0];
  const top = batters.sort((a, b) => b.runs - a.runs)[0];
  const tight = bowlers.filter((b) => b.legal).sort((a, b) => a.runRate - b.runRate)[0];
  const recent = balls.slice(-12),
    wickets = recent.filter((b) => b.wicket).length;
  const pace = scoreboard(recent).runRate;
  const momentum = wickets
    ? "Bowling side took wickets"
    : pace > scoreboard(balls).runRate
      ? "Batting pace above innings average"
      : "Batting pace at or below innings average";
  return [
    "Most productive over so far · Over " + best.over + " added " + best.runs + " runs.",
    top.name + " leads with " + top.runs + " off the bat.",
    ...(tight ? [tight.name + " has the lowest economy at " + tight.runRate + "."] : []),
    "Last " +
      recent.length +
      " deliveries · " +
      total(recent) +
      " runs, " +
      wickets +
      " wickets. " +
      momentum +
      ".",
  ];
}
