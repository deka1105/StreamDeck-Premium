import { test } from "node:test";
import assert from "node:assert/strict";
import { keycaps } from "../src/widgets/deck.js";

test("shortcut combos become keycaps", () => {
  assert.deepEqual(keycaps("cmd+shift+4"), ["⌘", "⇧", "4"]);
  assert.deepEqual(keycaps("ctrl+alt+Delete"), ["⌃", "⌥", "⌫"]);
  assert.deepEqual(keycaps("cmd+space"), ["⌘", "Space"]);
  assert.deepEqual(keycaps(""), []);
  assert.deepEqual(keycaps(undefined), []);
});
