import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreboard, type Ball } from "../src/cricket.js";

const ball = (b: Partial<Ball>): Ball => ({
  innings: 1,
  over: 1,
  ball: 1,
  batter: "A",
  bowler: "B",
  runs: 0,
  extra: null,
  extraRuns: 0,
  wicket: false,
  ...b,
});

test("wides add runs but are not legal balls", () => {
  const s = scoreboard([ball({ runs: 4 }), ball({ extra: "wide", extraRuns: 1 }), ball({ wicket: true })]);
  assert.deepEqual([s.runs, s.wickets, s.overs, s.runRate], [5, 1, "0.2", 15]);
});

test("second innings has a target", () => {
  const s = scoreboard([ball({ runs: 6 }), ball({ innings: 2, runs: 1 })]);
  assert.deepEqual([s.runs, s.target], [1, 7]);
});
import { situation } from "../src/stats.js";
import { crease, inningsOver, nextBall } from "../src/simulator.js";
test("chase, tie, all out and illegal delivery rotation", () => {
  const first = Array.from({ length: 30 }, () => ball({ runs: 1 }));
  const tied = first.map((b) => ({ ...b, innings: 2 }));
  assert.equal(situation([...first, ...tied]).result, "Match tied");
  const chase = [
    ...first,
    ...tied.slice(0, 29),
    ball({ innings: 2, runs: 2, extra: "noball", extraRuns: 1 }),
  ];
  assert.equal(situation(chase).result, "Coastal XI won by 10 wickets");
  assert.throws(() => nextBall(chase));
  assert.ok(inningsOver(Array.from({ length: 10 }, () => ball({ wicket: true }))));
  assert.deepEqual(crease([ball({ extra: "noball", extraRuns: 1, runs: 1 })], 1), {
    striker: "Kabir",
    partner: "Aarav",
    legal: 0,
  });
  assert.equal(crease(first.slice(0, 6), 1).striker, "Kabir");
});
import { deliveryLabel } from "../src/cricket.js";
test("delivery labels use completed overs, including extras", () => {
  assert.equal(deliveryLabel({ over: 1, ball: 1 }), "0.1");
  assert.equal(deliveryLabel({ over: 3, ball: 6 }), "2.6");
  assert.equal(deliveryLabel({ over: 4, ball: 1 }), "3.1");
});
