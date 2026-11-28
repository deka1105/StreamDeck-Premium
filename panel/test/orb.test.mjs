import { test } from "node:test";
import assert from "node:assert/strict";
import { orbKind, drawOrb } from "../src/orb.js";

test("session states map to orb kinds", () => {
  assert.equal(orbKind("working"), "working");
  assert.equal(orbKind("tool"), "tool");
  for (const s of ["permission", "input", "question"]) assert.equal(orbKind(s), "waiting");
  for (const s of ["idle", "finished", undefined]) assert.equal(orbKind(s), "idle");
});

test("an orb frame draws every dot inside the canvas", () => {
  const arcs = [];
  const ctx = { clearRect() {}, beginPath() {}, fill() {}, set fillStyle(v) {}, arc: (x, y, r) => arcs.push([x, y, r]) };
  drawOrb(ctx, 28, "working", 1.2, [255, 255, 255]);
  assert.equal(arcs.length, 72);
  for (const [x, y, r] of arcs) {
    assert.ok(x - r >= 0 && x + r <= 28 && y - r >= 0 && y + r <= 28);
  }
});
