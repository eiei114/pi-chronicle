import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderChronicle } from "../lib/render-chronicle.ts";
import { formatTime } from "../extensions/chronicle-core.ts";

function makeSession(overrides = {}) {
  return {
    name: "2026-08-17",
    project: { key: "test", progressDir: "/tmp/Progress" },
    startedAt: new Date(2026, 7, 17, 10, 30),
    marks: [],
    beats: [],
    ...overrides,
  };
}

describe("renderChronicle", () => {
  it("renders the chronicle heading and started/ended timestamps", () => {
    const startedAt = new Date(2026, 7, 17, 10, 30);
    const endedAt = new Date(2026, 7, 17, 12, 45);
    const md = renderChronicle(makeSession({ name: "2026-08-17", startedAt }), endedAt);

    assert.match(md, /^# Chronicle — 2026-08-17\n/);
    assert.match(md, /started: 2026-08-17 10:30/);
    assert.match(md, /ended: 2026-08-17 12:45/);
  });

  it("renders empty marks and beats sections", () => {
    const md = renderChronicle(
      makeSession(),
      new Date(2026, 7, 17, 11, 0),
    );

    assert.match(md, /## Marks\n\n/);
    assert.match(md, /## Beats\n$/);
    assert.doesNotMatch(md, /## Closing/);
  });

  it("renders mark entries with localized times", () => {
    const markTime = new Date(2026, 7, 17, 9, 15);
    const md = renderChronicle(
      makeSession({
        marks: [{ time: markTime, label: "Started refactor" }],
      }),
      new Date(2026, 7, 17, 11, 0),
    );

    assert.match(
      md,
      new RegExp(`- ${formatTime(markTime).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} — Started refactor`),
    );
  });

  it("renders beat entries with type and label", () => {
    const beatTime = new Date(2026, 7, 17, 10, 5);
    const md = renderChronicle(
      makeSession({
        beats: [{ time: beatTime, type: "decision", label: "Use lib module" }],
      }),
      new Date(2026, 7, 17, 11, 0),
    );

    assert.match(
      md,
      new RegExp(
        `### ${formatTime(beatTime).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} · decision · Use lib module`,
      ),
    );
    assert.match(md, /## Beats\n### /);
  });

  it("renders a session crossing local midnight with exact local timestamps", () => {
    // One fixture, both formatter paths: header dates come from the renderer's
    // own clock formatter, entry times from the shared Intl-based formatTime.
    const startedAt = new Date(2026, 7, 17, 23, 50);
    const markTime = new Date(2026, 7, 17, 23, 55);
    const beatTime = new Date(2026, 7, 18, 0, 5);
    const endedAt = new Date(2026, 7, 18, 0, 20);
    const md = renderChronicle(
      makeSession({
        name: "2026-08-17",
        startedAt,
        marks: [{ time: markTime, label: "Evening checkpoint" }],
        beats: [
          {
            time: beatTime,
            type: "decision",
            label: "Keep the rollover fixture",
          },
        ],
      }),
      endedAt,
    );

    assert.match(md, /^# Chronicle — 2026-08-17\n/);
    assert.match(md, /started: 2026-08-17 23:50\n/);
    assert.match(md, /ended: 2026-08-18 00:20\n/);

    // Documented HH:MM shape, with existing section and label formatting.
    assert.match(md, /## Marks\n- 23:55 — Evening checkpoint\n/);
    assert.match(
      md,
      /## Beats\n### 00:05 · decision · Keep the rollover fixture\n/,
    );

    // After-midnight is 00:05 on a 24-hour clock, never 24:05.
    assert.doesNotMatch(md, /\b24:05\b/);
    assert.doesNotMatch(md, /2026-08-17 24:/);

    // Entry times and header dates must agree on the same local clock.
    assert.equal(formatTime(markTime), "23:55");
    assert.equal(formatTime(beatTime), "00:05");
  });

  it("renders exact local midnight as 00:00 on both formatting paths", () => {
    const midnight = new Date(2026, 7, 18, 0, 0);
    const md = renderChronicle(
      makeSession({
        beats: [{ time: midnight, type: "milestone", label: "Day rolled over" }],
      }),
      new Date(2026, 7, 18, 0, 1),
    );

    assert.match(md, /### 00:00 · milestone · Day rolled over\n/);
    assert.match(md, /ended: 2026-08-18 00:01\n/);
    assert.equal(formatTime(midnight), "00:00");
  });

  it("renders an optional closing note section", () => {
    const md = renderChronicle(
      makeSession(),
      new Date(2026, 7, 17, 11, 0),
      "Shipped markdown coverage",
    );

    assert.match(md, /## Closing\nShipped markdown coverage\n/);
  });

  it("omits the closing section when no note is provided", () => {
    const md = renderChronicle(
      makeSession(),
      new Date(2026, 7, 17, 11, 0),
      undefined,
    );

    assert.doesNotMatch(md, /## Closing/);
  });
});
