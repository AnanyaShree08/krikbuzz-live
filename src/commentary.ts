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
  if (ball.extra === "noball")
    return [
      "a no-ball, with {batRuns} off the bat and {extras} in extras",
      "{batRuns} off the bat plus {extras} for the no-ball",
    ];
  if (!ball.runs) return ["a dot ball", "no run", "nothing added from that delivery"];
  if (ball.runs === 4 || ball.runs === 6)
    return ["a boundary for {batRuns}", "{batRuns} off the bat", "{batter} gets {batRuns}"];
  return ["{batRuns} off the bat", "{batter} gets {batRuns}", "{batRuns} added to the score"];
}

function runCount(runs: number) {
  return `${runs} ${runs === 1 ? "run" : "runs"}`;
}

function render(ball: Ball, line: string) {
  const text = line
    .replaceAll("{bowler}", ball.bowler)
    .replaceAll("{batter}", ball.batter)
    .replaceAll("{batRuns}", runCount(ball.runs))
    .replaceAll("{extras}", runCount(ball.extraRuns));
  return text[0].toUpperCase() + text.slice(1);
}

export function templateLine(ball: Ball) {
  return render(ball, commentaryFrames[0].replace("{outcome}", commentaryOutcomes(ball)[0]));
}

export function renderCommentary(ball: Ball, line: unknown) {
  // Exact membership covers written-out numbers and invented events as well as digits.
  if (
    typeof line !== "string" ||
    !commentaryOutcomes(ball).some((outcome) =>
      commentaryFrames.some((frame) => frame.replace("{outcome}", outcome) === line),
    )
  )
    return null;
  return render(ball, line);
}

// These grammars express only facts present in the delivery. The model writes
// the sentence; the server accepts it only when its roles and quantities match.
export function scoringPhrases(ball: Ball): string[] {
  if (ball.wicket)
    return [
      "{bowler} dismisses {batter}",
      "{bowler} takes the wicket of {batter}",
      "Out! {batter} falls to {bowler}",
      "{bowler} ends {batter}'s innings",
      "A wicket for {bowler} as {batter} departs",
    ];
  if (ball.extra === "wide")
    return [
      "{bowler} bowls a wide to {batter} for {extras}",
      "Wide from {bowler} to {batter}, adding {extras}",
      "{extras} in wides as {bowler} bowls to {batter}",
      "{bowler} concedes {extras} for a wide to {batter}",
    ];
  if (ball.extra === "noball")
    return [
      "{batter} scores {batRuns} off {bowler} with {extras} for the no-ball",
      "No-ball from {bowler}! {batter} scores {batRuns} and the no-ball adds {extras}",
      "{bowler} bowls a no-ball to {batter}: {extras} for the no-ball and {batRuns} off the bat",
      "{batRuns} for {batter}, plus {extras} for {bowler}'s no-ball",
      "{bowler} concedes {extras} for a no-ball and {batter} scores {batRuns}",
      "{batter} takes {batRuns} off {bowler}, with another {extras} for the no-ball",
    ];
  if (!ball.runs)
    return [
      "{bowler} bowls a dot ball to {batter}",
      "{batter} faces a dot ball from {bowler}",
      "{bowler} keeps {batter} scoreless this ball",
      "Nothing for {batter} off that delivery from {bowler}",
    ];
  const boundary =
    ball.runs === 4 || ball.runs === 6
      ? [
          "Boundary! {batter} takes {batRuns} off {bowler}",
          "{bowler} concedes {batRuns} to {batter}",
          "{batRuns} for {batter} against {bowler}",
        ]
      : [];
  return ["scores", "takes", "collects", "picks up"]
    .flatMap((verb) =>
      ["off", "against", "from"].map((preposition) => `{batter} ${verb} {batRuns} ${preposition} {bowler}`),
    )
    .concat(boundary);
}

export function resolveDraft(ball: Ball, wording: string) {
  const normalize = (value: string) => value.trim().toLowerCase().replace(/[.!]$/, "");
  const incoming = normalize(wording);
  const patterns = scoringPhrases(ball).map((phrase) => phrase + ".");
  patterns.push(
    ...commentaryFrames.flatMap((frame) =>
      commentaryOutcomes(ball).map((outcome) => frame.replace("{outcome}", outcome)),
    ),
  );
  for (const pattern of patterns) {
    const text = render(ball, pattern);
    if (incoming === normalize(text) || incoming === normalize(pattern)) return { line: pattern, text };
  }
  return null;
}

export function bundledPhrases(ball: Ball) {
  return scoringPhrases(ball).map((pattern) => render(ball, pattern + "."));
}
