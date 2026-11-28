import { test } from "node:test";
import assert from "node:assert/strict";
import { quotaPace } from "../src/widgets/ai.js";

const H = 3600_000;
test("limit pace: elapsed share and usage at reset", () => {
  const now = 1_000_000_000;
  // 5-hour window, 2 h left → 60% gone; 40% used → ~67% at reset at the same pace.
  const p = quotaPace({ used: 40, resetsAt: now + 2 * H }, null, 5 * H, now);
  assert.equal(Math.round(p.elapsed), 60);
  assert.equal(Math.round(p.projected), 67);
  // A host-given "full at" after the reset: interpolate to the reset.
  const q = quotaPace({ used: 40, resetsAt: now + 2 * H }, now + 4 * H, 5 * H, now);
  assert.equal(Math.round(q.projected), 70);
  // Never above 100, never below what's used.
  assert.equal(quotaPace({ used: 90, resetsAt: now + 4 * H }, null, 5 * H, now).projected, 100);
  assert.equal(quotaPace({ used: 50 }, null, 5 * H, now), null);
});
