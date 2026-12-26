import type { Ball } from "./cricket.js";

export const commentaryFrames = [
  "{bowler} to {batter}: {outcome}.",
  "{batter} faces {bowler} — {outcome}.",
  "{outcome} as {bowler} bowls to {batter}.",
  "{bowler} bowls to {batter} — {outcome}!",
  "{batter} against {bowler}: {outcome}.",
];

export function commentaryOutcomes(ball: Ball): string[] {
  if (ball.wicket) return ["a wicket", "{batter} is out", "the batter has to go"];
  if (ball.extra === "wide") return ["a wide worth {extras}", "a wide adds {extras}", "{extras} from a wide"];
  if (ball.extra === "noball") return ["a no-ball, with {batRuns} off the bat and {extras} in extras", "{batRuns} off the bat plus {extras} for the no-ball"];
  if (!ball.runs) return ["a dot ball", "no run", "nothing added from that delivery"];
  if (ball.runs === 4 || ball.runs === 6) return ["a boundary for {batRuns}", "{batRuns} off the bat", "{batter} gets {batRuns}"];
  return ["{batRuns} off the bat", "{batter} gets {batRuns}", "{batRuns} added to the score"];
}

function runCount(runs: number) {
  return `${runs} ${runs === 1 ? "run" : "runs"}`;
}

function render(ball: Ball, line: string) {
  const text = line.replaceAll("{bowler}", ball.bowler).replaceAll("{batter}", ball.batter)
    .replaceAll("{batRuns}", runCount(ball.runs)).replaceAll("{extras}", runCount(ball.extraRuns));
  return text[0].toUpperCase() + text.slice(1);
}

export function templateLine(ball: Ball) {
  return render(ball, commentaryFrames[0].replace("{outcome}", commentaryOutcomes(ball)[0]));
}

export function renderCommentary(ball: Ball, line: unknown) {
  // Exact membership covers written-out numbers and invented events as well as digits.
  if (typeof line !== "string" || !commentaryOutcomes(ball).some(outcome =>
    commentaryFrames.some(frame => frame.replace("{outcome}", outcome) === line))) return null;
  return render(ball, line);
}
