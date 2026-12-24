import type { Ball } from "./cricket.js";
import { llm } from "./llm.js";

export function templateLine(b: Ball) {
  const who = `${b.bowler} to ${b.batter}`;
  if (b.wicket) return `${who}: OUT! ${b.batter} has to go.`;
  if (b.extra === "wide") return `${who}: wide, an extra run.`;
  if (b.extra === "noball") return `${who}: no-ball, ${b.runs} off the bat plus the extra.`;
  if (b.runs === 6) return `${who}: SIX!`;
  if (b.runs === 4) return `${who}: FOUR!`;
  if (b.runs === 0) return `${who}: dot ball.`;
  return `${who}: ${b.runs} run${b.runs > 1 ? "s" : ""}.`;
}

let lastCall = 0;

export async function commentary(b: Ball, useAi: boolean) {
  // Spaced out to protect the free quota; other balls get the template line.
  if (!useAi || Date.now() - lastCall < 10_000) return templateLine(b);
  lastCall = Date.now();
  const facts = templateLine(b);
  const line = await llm(
    "Rewrite this cricket ball as one lively commentary sentence. Use only the facts given. Do not write any digits, scores or statistics.",
    facts);
  // Reject anything containing numbers the model might have made up.
  return line && !/\d/.test(line) && line.length < 200 ? line : facts;
}
