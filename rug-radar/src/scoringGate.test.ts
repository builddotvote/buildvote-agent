import { test } from "node:test";
import assert from "node:assert/strict";
import { ScoringGate, SKIPPED_WINDOW_MS } from "./scoringGate.js";

test("allows acquiring up to the cap", () => {
  const gate = new ScoringGate(2);
  assert.equal(gate.tryAcquire(), true);
  assert.equal(gate.tryAcquire(), true);
});

test("rejects once the cap is reached", () => {
  const gate = new ScoringGate(2);
  gate.tryAcquire();
  gate.tryAcquire();
  assert.equal(gate.tryAcquire(), false);
});

test("release frees a slot for a later acquire", () => {
  const gate = new ScoringGate(1);
  assert.equal(gate.tryAcquire(), true);
  assert.equal(gate.tryAcquire(), false);
  gate.release();
  assert.equal(gate.tryAcquire(), true);
});

test("a cap of 0 rejects immediately", () => {
  const gate = new ScoringGate(0);
  assert.equal(gate.tryAcquire(), false);
});

test("skippedCount() counts each turned-away mint once and forgets it after the window", () => {
  const gate = new ScoringGate(1);
  gate.tryAcquire("A", 0);
  gate.tryAcquire("B", 1000);
  gate.tryAcquire("B", 2000);
  gate.tryAcquire("C", 3000);
  assert.equal(gate.skippedCount(3000), 2);
  assert.equal(gate.skippedCount(2000 + SKIPPED_WINDOW_MS), 1);
  assert.equal(gate.skippedCount(3000 + SKIPPED_WINDOW_MS), 0);
});

test("skippedCount() drops a mint that gets a slot later", () => {
  const gate = new ScoringGate(1);
  gate.tryAcquire("A", 0);
  gate.tryAcquire("B", 0);
  gate.release();
  gate.tryAcquire("B", 1);
  assert.equal(gate.skippedCount(1), 0);
});
