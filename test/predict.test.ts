import { test } from "node:test";
import assert from "node:assert/strict";
import { points } from "../src/predict.js";

test("10 for the right bucket, 3 for the next one, else 0", () => {
  assert.deepEqual([points("0-5", 5), points("6-10", 5), points("11+", 5), points("11+", 11)], [10, 3, 0, 10]);
});
