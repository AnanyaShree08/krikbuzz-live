import { scoreboard, type Ball } from "./cricket.js";

export const OVERS = 5;
const teams = [
  ["Aarav", "Kabir", "Vihaan", "Ishaan", "Reyansh", "Arjun", "Dev", "Rohan", "Neel", "Om", "Yash"],
  ["Zayan", "Farhan", "Aditya", "Samar", "Tanish", "Ved", "Ayaan", "Harsh", "Jai", "Manav", "Parth"],
];
const runOutcomes = [0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4, 4, 6];

function inningsFinished(score: ReturnType<typeof scoreboard>) {
  return score.legal >= OVERS * 6 || score.wickets >= 10 || (score.target !== null && score.runs >= score.target);
}

export function inningsOver(history: Ball[]) {
  return inningsFinished(scoreboard(history));
}

export function nextBall(history: Ball[], random = Math.random): Ball {
  const score = scoreboard(history);
  const innings = score.innings === 1 && inningsFinished(score) ? 2 : score.innings;
  let striker = 0, other = 1, next = 2, legal = 0;
  for (const ball of history) {
    if (ball.innings !== innings) continue;
    if (ball.wicket) striker = next++;
    else if (ball.runs % 2) [striker, other] = [other, striker];
    if (!ball.extra && ++legal % 6 === 0) [striker, other] = [other, striker];
  }
  const over = Math.floor(legal / 6) + 1;
  const roll = random();
  const extra = roll < 0.04 ? "wide" : roll < 0.06 ? "noball" : null;
  const wicket = !extra && random() < 0.06;
  const runs = wicket || extra === "wide" ? 0 : runOutcomes[Math.floor(random() * runOutcomes.length)];
  return {
    innings, over, ball: (legal % 6) + 1,
    batter: teams[innings - 1][striker], bowler: teams[2 - innings][10 - ((over - 1) % OVERS)],
    runs, extra, extraRuns: extra ? 1 : 0, wicket,
  };
}
