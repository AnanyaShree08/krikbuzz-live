import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreboard, type Ball } from "../src/cricket.js";

const ball = (b: Partial<Ball>): Ball =>
  ({ innings: 1, over: 1, ball: 1, batter: "A", bowler: "B", runs: 0, extra: null, extraRuns: 0, wicket: false, ...b });

test("wides add runs but are not legal balls", () => {
  const s = scoreboard([ball({ runs: 4 }), ball({ extra: "wide", extraRuns: 1 }), ball({ wicket: true })]);
  assert.deepEqual([s.runs, s.wickets, s.overs, s.runRate], [5, 1, "0.2", 15]);
});

test("second innings has a target", () => {
  const s = scoreboard([ball({ runs: 6 }), ball({ innings: 2, runs: 1 })]);
  assert.deepEqual([s.runs, s.target], [1, 7]);
});
