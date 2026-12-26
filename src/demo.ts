import type { Ball } from "./cricket.js";
import { renderCommentary, templateLine } from "./commentary.js";
import { inningsOver, nextBall } from "./simulator.js";
import commentary from "./demo-commentary.json" with { type: "json" };

export function buildDemoBalls(): Ball[] {
  let seed = 20261227;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const balls: Ball[] = [];
  do {
    balls.push(nextBall(balls, random));
  } while (balls.at(-1)!.innings === 1 || !inningsOver(balls));
  return balls;
}

const fixture = buildDemoBalls().map((ball, i) => ({
  ball,
  text: renderCommentary(ball, commentary.lines[i]) ?? templateLine(ball),
}));

export function demoDelivery(history: Ball[]) {
  const delivery = fixture[history.length];
  if (!delivery) return undefined;
  // A running pre-upgrade cycle can finish on its original simulator.
  const matchesFixture = history.every((ball, i) => {
    const expected = fixture[i].ball;
    return ball.innings === expected.innings && ball.over === expected.over && ball.ball === expected.ball &&
      ball.batter === expected.batter && ball.bowler === expected.bowler && ball.runs === expected.runs &&
      ball.extra === expected.extra && ball.extraRuns === expected.extraRuns && ball.wicket === expected.wicket;
  });
  return matchesFixture ? delivery : undefined;
}
