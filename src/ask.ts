import type { Ball } from "./cricket.js";
import { scoreboard } from "./cricket.js";
import { llm } from "./llm.js";

export const REFUSAL = "I can't answer that from this match's data.";
export type Intent = "top_scorer" | "top_bowler" | "score" | "target" | "sixes" | "fours" | "none";

export function keywordIntent(q: string): Intent {
  if (/will|predict|who.*win|yesterday|last (match|season|year)|career|history/i.test(q)) return "none";
  if (/top (run.?)?scorer|most runs|highest scorer/i.test(q)) return "top_scorer";
  if (/most wickets|top (wicket|bowler)|best bowler/i.test(q)) return "top_bowler";
  if (/\bsix(es)?\b/i.test(q)) return "sixes";
  if (/\bfours?\b|boundar/i.test(q)) return "fours";
  if (/target|need|chas/i.test(q)) return "target";
  if (/score|how many (runs|wickets|overs)|run.?rate/i.test(q)) return "score";
  return "none";
}

// Every number in an answer is calculated here from stored balls, never by the AI.
export function answer(intent: Intent, balls: Ball[], question = ""): string {
  if (!balls.length || /will|predict|yesterday|last (match|season|year)|career|history/i.test(question)) return REFUSAL;
  const total = (get: (b: Ball) => [string, number]) => {
    const sums = new Map<string, number>();
    for (const b of balls) { const [name, n] = get(b); sums.set(name, (sums.get(name) ?? 0) + n); }
    const max = Math.max(...sums.values());
    return { sums, max, names: [...sums].filter(([, n]) => n === max).map(([name]) => name).join(", ") };
  };
  const names = [...new Set(balls.map(b => b.batter))];
  const player = names.find(n => new RegExp(`\\b${n}\\b`, "i").test(question));
  if (player && !/wicket|bowl|econom/i.test(question)) {
    const mine = balls.filter(b => b.batter === player);
    return `${player} has ${mine.reduce((s, b) => s + b.runs, 0)} runs from ${mine.filter(b => b.extra !== "wide").length} balls in this match.`;
  }
  if (player) return REFUSAL;

  const s = scoreboard(balls);
  if (intent === "score") return `Innings ${s.innings}: ${s.runs}/${s.wickets} after ${s.overs} overs, run rate ${s.runRate}.`;
  if (intent === "target") {
    return s.target === null ? "There is no target yet: it is the first innings."
      : `The target is ${s.target}. ${Math.max(0, s.target - s.runs)} more runs are needed.`;
  }
  if (intent === "none") return REFUSAL;
  const found = total(b =>
    intent === "top_scorer" ? [b.batter, b.runs] :
    intent === "top_bowler" ? [b.bowler, b.wicket ? 1 : 0] :
    [b.batter, b.runs === (intent === "sixes" ? 6 : 4) ? 1 : 0]);
  const what = { top_scorer: "runs", top_bowler: "wicket(s)", sixes: "six(es)", fours: "four(s)" }[intent];
  return found.max ? `${found.names}: ${found.max} ${what}, the most in this match.` : `No ${what} yet in this match.`;
}

export async function ask(question: string, balls: Ball[]) {
  let intent = keywordIntent(question);
  if (intent === "none") {
    // The AI only picks a category; it never writes the answer.
    const reply = await llm(
      "Classify the cricket question about the current match as exactly one word: top_scorer, top_bowler, score, target, sixes, fours, none. Use none if unsure.",
      question);
    if (["top_scorer", "top_bowler", "score", "target", "sixes", "fours"].includes(reply ?? "")) intent = reply as Intent;
  }
  return answer(intent, balls, question);
}
