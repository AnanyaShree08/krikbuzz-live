export type Ball = {
  innings: number; over: number; ball: number;
  batter: string; bowler: string;
  runs: number;                      // runs off the bat
  extra: "wide" | "noball" | null;
  extraRuns: number;
  wicket: boolean;
};

// Pure function: the score is always calculated from the stored balls.
export function scoreboard(balls: Ball[]) {
  const innings = balls.at(-1)?.innings ?? 1;
  let runs = 0, wickets = 0, legal = 0, target: number | null = null, first = 0;
  for (const b of balls) {
    if (b.innings !== innings) { first += b.runs + b.extraRuns; continue; }
    runs += b.runs + b.extraRuns;
    if (b.wicket) wickets++;
    if (!b.extra) legal++;           // wides and no-balls don't count in the over
  }
  if (innings === 2) target = first + 1;
  const overs = `${Math.floor(legal / 6)}.${legal % 6}`;
  const runRate = legal ? Number((runs * 6 / legal).toFixed(2)) : 0;
  return { innings, runs, wickets, legal, overs, runRate, target };
}

// The sixth ball of over 3 is labelled 2.6. After it, the score reads 3.0.
export function deliveryLabel(ball: Pick<Ball,"over"|"ball">) {
 return (ball.over-1)+"."+ball.ball;
}
