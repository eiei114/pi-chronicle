import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { registerChronicleBeat } from "../extensions/chronicle-beat.ts";
import { registerChronicleMark } from "../extensions/chronicle-mark.ts";
import { formatTime } from "../extensions/chronicle-core.ts";
import { BEAT_TYPE_LABELS } from "../lib/session.ts";

function createHarness({ selectedType, label, now } = {}) {
  const session = {
    name: "capture-test",
    project: { key: "pi-chronicle", progressDir: "unused" },
    startedAt: new Date("2026-09-07T11:30:00Z"),
    marks: [],
    beats: [],
  };
  const commands = new Map();
  const pi = {
    registerCommand(name, command) {
      commands.set(name, command);
    },
  };
  registerChronicleMark(pi, () => session, now);
  registerChronicleBeat(pi, () => session, now);

  const prompts = [];
  const footerUpdates = [];
  const notifications = [];
  const ctx = {
    ui: {
      async select(prompt, options) {
        prompts.push(prompt);
        if (selectedType !== undefined) {
          assert.ok(options.includes(selectedType), "selected display label should be offered");
        }
        return selectedType;
      },
      async input(prompt) {
        prompts.push(prompt);
        return label;
      },
      setStatus(key, text) {
        footerUpdates.push([key, text]);
      },
      notify(message, level) {
        notifications.push({ message, level });
      },
    },
  };

  return {
    session,
    prompts,
    footerUpdates,
    notifications,
    async run(name) {
      const command = commands.get(name);
      assert.ok(command, `${name} should be registered`);
      await command.handler("", ctx);
    },
  };
}

/**
 * A capture must read the clock once. The first call is the instant the entry
 * stores and confirms; any later call returns the next minute, so a handler
 * that reads the clock twice fails the notification assertion below.
 */
function createBoundaryClock() {
  const captured = new Date(2026, 8, 7, 14, 59, 59, 900);
  const nextMinute = new Date(2026, 8, 7, 15, 0, 0, 100);
  const calls = [];
  return {
    captured,
    nextMinute,
    calls,
    now: () => {
      const at = calls.length === 0 ? captured : nextMinute;
      calls.push(at);
      return at;
    },
  };
}

describe("Chronicle capture commands", () => {
  it("saves trimmed labels, maps a beat display label to its type, and refreshes counts", async () => {
    const { session, prompts, footerUpdates, run } = createHarness({
      selectedType: BEAT_TYPE_LABELS.milestone,
      label: " \tCapture complete  ",
    });

    await run("chronicle:mark");
    assert.deepEqual(session.marks.map(({ label }) => label), ["Capture complete"]);
    assert.deepEqual(session.beats, []);
    assert.deepEqual(footerUpdates, [["chronicle", "● pi-chronicle · 1m 0b"]]);

    await run("chronicle:beat");
    assert.deepEqual(session.beats.map(({ type, label }) => ({ type, label })), [
      { type: "milestone", label: "Capture complete" },
    ]);
    assert.deepEqual(session.marks.map(({ label }) => label), ["Capture complete"]);
    assert.deepEqual(prompts, ["Mark label:", "Beat type:", "Label:"]);
    assert.deepEqual(footerUpdates, [
      ["chronicle", "● pi-chronicle · 1m 0b"],
      ["chronicle", "● pi-chronicle · 1m 1b"],
    ]);
  });

  it("skips label input and leaves the session and footer untouched when beat selection is canceled", async () => {
    const { session, prompts, footerUpdates, run } = createHarness({
      label: "Should not be requested",
    });
    const before = structuredClone(session);

    await run("chronicle:beat");

    assert.deepEqual(prompts, ["Beat type:"]);
    assert.deepEqual(session, before);
    assert.deepEqual(footerUpdates, []);
  });

  for (const [name, label] of [["canceled", undefined], ["whitespace-only", " \t\n "]]) {
    for (const [command, expectedPrompts] of [
      ["chronicle:mark", ["Mark label:"]],
      ["chronicle:beat", ["Beat type:", "Label:"]],
    ]) {
      it(`leaves the session and footer untouched for a ${name} ${command} label`, async () => {
        const { session, prompts, footerUpdates, run } = createHarness({
          selectedType: BEAT_TYPE_LABELS.blocker,
          label,
        });
        const before = structuredClone(session);

        await run(command);

        assert.deepEqual(prompts, expectedPrompts);
        assert.deepEqual(session, before);
        assert.deepEqual(footerUpdates, []);
      });
    }
  }

  it("stores and confirms the same instant for a mark captured on a minute boundary", async () => {
    const clock = createBoundaryClock();
    const { session, notifications, run } = createHarness({
      label: "Boundary mark",
      now: clock.now,
    });

    await run("chronicle:mark");

    assert.equal(clock.calls.length, 1, "one capture reads the clock once");
    assert.equal(session.marks.length, 1);
    assert.equal(session.marks[0].time.getTime(), clock.captured.getTime());
    assert.deepEqual(notifications, [
      {
        message: `Mark: Boundary mark @ ${formatTime(session.marks[0].time)}`,
        level: "info",
      },
    ]);
    assert.equal(notifications[0].message, "Mark: Boundary mark @ 14:59");
  });

  it("stores and confirms the same instant for a beat captured on a minute boundary", async () => {
    const clock = createBoundaryClock();
    const { session, notifications, run } = createHarness({
      selectedType: BEAT_TYPE_LABELS.milestone,
      label: "Boundary beat",
      now: clock.now,
    });

    await run("chronicle:beat");

    assert.equal(clock.calls.length, 1, "one capture reads the clock once");
    assert.equal(session.beats.length, 1);
    assert.equal(session.beats[0].time.getTime(), clock.captured.getTime());
    assert.deepEqual(notifications, [
      {
        message: `Beat: milestone · Boundary beat @ ${formatTime(session.beats[0].time)}`,
        level: "info",
      },
    ]);
    assert.equal(notifications[0].message, "Beat: milestone · Boundary beat @ 14:59");
  });

  it("reads the clock exactly once for each capture in a session", async () => {
    const clock = createBoundaryClock();
    const { session, notifications, run } = createHarness({
      selectedType: BEAT_TYPE_LABELS.decision,
      label: "Two captures",
      now: clock.now,
    });

    await run("chronicle:mark");
    await run("chronicle:beat");

    assert.equal(clock.calls.length, 2, "each capture reads the clock once");
    assert.deepEqual(
      [session.marks[0].time, session.beats[0].time].map((time) => time.getTime()),
      [clock.captured.getTime(), clock.nextMinute.getTime()],
    );
    assert.deepEqual(notifications, [
      {
        message: `Mark: Two captures @ ${formatTime(session.marks[0].time)}`,
        level: "info",
      },
      {
        message: `Beat: decision · Two captures @ ${formatTime(session.beats[0].time)}`,
        level: "info",
      },
    ]);
  });
});
