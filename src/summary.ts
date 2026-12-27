import { situation } from "./stats.js";
import { scoreboard, type Ball } from "./cricket.js";

export type InningsSummary = { innings: number; highlights: [string, string, string] };

export function inningsSummary(history: Ball[]): InningsSummary {
  const score = scoreboard(history);
  const batting = new Map<string, number>();
  for (const ball of history) {
    if (ball.innings === score.innings) batting.set(ball.batter, (batting.get(ball.batter) ?? 0) + ball.runs);
  }
  const topRuns = Math.max(0, ...batting.values());
  const leaders = [...batting].filter(([, runs]) => runs === topRuns).map(([name]) => name);
  const names = new Intl.ListFormat("en", { type: "conjunction" }).format(leaders);
  const battingHighlight = !topRuns
    ? "No runs were scored off the bat."
    : `${names} ${leaders.length === 1 ? "led the batting with" : "shared the batting lead with"} ${topRuns} ${topRuns === 1 ? "run" : "runs"} off the bat${leaders.length === 1 ? "" : " each"}.`;

  // Deterministic recap wording. All names, figures, and outcomes come from stored deliveries.
  const chaseHighlight =
    score.target === null
      ? `The chase will start with a target of ${score.runs + 1}.`
      : score.runs >= score.target
        ? `The batting side reached its target of ${score.target}.`
        : score.runs === score.target - 1
          ? `The scores were level at ${score.runs}.`
          : `The batting side fell short of its target of ${score.target}.`;
  const result = situation(history).result;
  return {
    innings: score.innings,
    highlights: [
      `The innings closed at ${score.runs}/${score.wickets} after ${score.overs} overs.`,
      battingHighlight,
      result && result !== "Match tied" ? result : chaseHighlight,
    ],
  };
}
