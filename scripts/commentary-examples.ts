import type { Ball } from "../src/cricket.js";
import { inningsOver, nextBall } from "../src/simulator.js";

// Reproducible examples for offline wording generation and validation.
export function buildExampleBalls(): Ball[] {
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
