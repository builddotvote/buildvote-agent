import test from "node:test";
import assert from "node:assert/strict";
import { scoreClass, renderLaunch, skippedNotice } from "./feed.js";

test("scoreClass: below 40 is low", () => {
  assert.equal(scoreClass(0), "low");
  assert.equal(scoreClass(39), "low");
});

test("scoreClass: 40-69 is medium", () => {
  assert.equal(scoreClass(40), "medium");
  assert.equal(scoreClass(69), "medium");
});

test("scoreClass: 70 and up is high", () => {
  assert.equal(scoreClass(70), "high");
  assert.equal(scoreClass(100), "high");
});

test("renderLaunch: includes the mint, score, and class for the score band", () => {
  const html = renderLaunch({
    mint: "Mint1111111111111111111111111111111111111",
    score: 85,
    signals: [{ name: "liquidity", score: 85, reasons: [] }],
  });

  assert.match(html, /Mint1111111111111111111111111111111111111/);
  assert.match(html, /class="score high">85</);
});

test("renderLaunch: renders each signal's name, score, and reasons", () => {
  const html = renderLaunch({
    mint: "Mint2222222222222222222222222222222222222",
    score: 42,
    signals: [
      { name: "holder-concentration", score: 42, reasons: ["top 10 hold 42% (30-50%)"] },
      { name: "liquidity", score: 10, reasons: ["deep real liquidity"] },
    ],
  });

  assert.match(html, /holder-concentration<\/span>: 42/);
  assert.match(html, /<li>top 10 hold 42% \(30-50%\)<\/li>/);
  assert.match(html, /liquidity<\/span>: 10/);
  assert.match(html, /<li>deep real liquidity<\/li>/);
});

test("renderLaunch: a launch with no signals renders without a signal block", () => {
  const html = renderLaunch({ mint: "Mint3", score: 0, signals: [] });

  assert.equal(html.includes("signal-name"), false);
});

const signal = (name: string) => ({ name, score: 0, reasons: [] });

test("renderLaunch: flags a partial score and names the missing signals", () => {
  const html = renderLaunch({
    mint: "Mint4",
    score: 0,
    signals: [signal("deployer-history"), signal("liquidity")],
  });

  assert.match(html, /Partial score: 2 of 4 signals checked\./);
  assert.match(html, /No data for: bundled-buys, holder-concentration\./);
});

test("renderLaunch: no partial notice when all four signals are present", () => {
  const html = renderLaunch({
    mint: "Mint5",
    score: 0,
    signals: ["deployer-history", "bundled-buys", "holder-concentration", "liquidity"].map(signal),
  });

  assert.equal(html.includes("Partial score"), false);
});

test("renderLaunch shows ? instead of 0 when no signal could be checked", () => {
  const html = renderLaunch({ mint: "m", score: 0, signals: [] });
  assert.match(html, /score unknown">\?</);
});

test("renderLaunch: says why a signal is missing when a note is given", () => {
  const html = renderLaunch({
    mint: "Mint6",
    score: 0,
    signals: [{ name: "liquidity", score: 0, reasons: [] }],
    notes: { "bundled-buys": "too busy to check: 13 early transaction(s) not read" },
  });
  assert.match(
    html,
    /bundled-buys \(too busy to check: 13 early transaction\(s\) not read\), holder-concentration/,
  );
});

test("skippedNotice: empty when nothing was missed, otherwise gives counts by cause", () => {
  assert.equal(skippedNotice(0, 0), "");
  assert.equal(skippedNotice(undefined, undefined), "");
  assert.match(skippedNotice(1, 0), /^1 launch was not scored.*: 1 because scoring was busy\./);
  assert.match(skippedNotice(0, 2), /^2 launches were not scored.*: 2 because every check failed\./);
  assert.match(skippedNotice(142, 3), /^145 launches .*142 because scoring was busy, 3 because every check failed.*does not mean safe/);
});
