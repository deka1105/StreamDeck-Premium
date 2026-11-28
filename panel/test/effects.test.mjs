import { test } from "node:test";
import assert from "node:assert/strict";
import { liteEffects } from "../src/display.js";

test("glass is dropped when asked, and automatically on slow Android phones only", () => {
  assert.equal(liteEffects("lite", {}), true);
  assert.equal(liteEffects("full", { userAgent: "Android", deviceMemory: 2 }), false);
  assert.equal(liteEffects("auto", { userAgent: "Mozilla/5.0 (Linux; Android 14)", deviceMemory: 2, hardwareConcurrency: 8 }), true);
  assert.equal(liteEffects("auto", { userAgent: "Mozilla/5.0 (Linux; Android 14)", deviceMemory: 8, hardwareConcurrency: 8 }), false);
  assert.equal(liteEffects("auto", { userAgent: "iPhone", deviceMemory: 2, hardwareConcurrency: 2 }), false);
  assert.equal(liteEffects(undefined, {}), false);
});
