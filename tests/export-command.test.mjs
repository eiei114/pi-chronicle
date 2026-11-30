import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs, {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { registerChronicleExport } from "../extensions/chronicle-export.ts";
import {
  EMPTY_SESSION_ENTRIES,
  NO_ACTIVE_SESSION,
  SNAPSHOT_SAVED,
} from "../lib/session-messages.ts";
import { renderChronicle } from "../lib/render-chronicle.ts";
import {
  chronicleFilePath,
  writeChronicleSnapshot,
} from "../lib/chronicle-output.ts";

function makeSession(progressDir, overrides = {}) {
  return {
    name: "2026-09-07",
    project: {
      key: "pi-chronicle",
      progressDir,
    },
    startedAt: new Date(2026, 8, 7, 11, 30),
    marks: [{ time: new Date(2026, 8, 7, 11, 35), label: "Started work" }],
    beats: [],
    ...overrides,
  };
}

function createPiHarness() {
  const commands = new Map();
  const pi = {
    registerCommand(name, command) {
      commands.set(name, command);
    },
  };

  return { commands, pi };
}

function createContext() {
  const notifications = [];
  const ctx = {
    ui: {
      notify(message, level) {
        notifications.push({ message, level });
      },
    },
  };

  return { ctx, notifications };
}

function getCommand(commands, name) {
  const command = commands.get(name);
  assert.ok(command, `${name} should be registered`);
  return command;
}

describe("chronicle:export", () => {
  it("writes a readable snapshot for the active session", async () => {
    const progressDir = mkdtempSync(join(tmpdir(), "pi-chronicle-export-"));
    const session = makeSession(progressDir);
    let activeSession = session;
    const { commands, pi } = createPiHarness();
    registerChronicleExport(pi, () => activeSession);
    const context = createContext();

    await getCommand(commands, "chronicle:export").handler("", context.ctx);

    const filePath = chronicleFilePath(session);
    assert.ok(existsSync(filePath));
    const content = readFileSync(filePath, "utf8");
    assert.match(content, /# Chronicle — 2026-09-07/);
    assert.match(content, /## Marks/);
    assert.match(content, /Started work/);
    assert.doesNotMatch(content, /## Closing/);
    assert.equal(context.notifications.length, 1);
    assert.equal(context.notifications[0].level, "info");
    assert.equal(
      context.notifications[0].message,
      SNAPSHOT_SAVED(filePath),
    );
    assert.equal(activeSession, session, "export should keep the session active");
  });

  it("warns when the active session has no marks or beats yet", async () => {
    const progressDir = mkdtempSync(join(tmpdir(), "pi-chronicle-export-"));
    const session = makeSession(progressDir, { marks: [], beats: [] });
    const { commands, pi } = createPiHarness();
    registerChronicleExport(pi, () => session);
    const context = createContext();

    await getCommand(commands, "chronicle:export").handler("", context.ctx);

    assert.deepEqual(context.notifications, [
      { message: EMPTY_SESSION_ENTRIES, level: "warning" },
    ]);
    assert.ok(!existsSync(chronicleFilePath(session)));
  });

  it("reports a blocked output directory and lets the same session retry", async (t) => {
    const root = mkdtempSync(join(tmpdir(), "pi-chronicle-export-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const blockedParent = join(root, "vault");
    writeFileSync(blockedParent, "not a directory", "utf8");

    const progressDir = join(blockedParent, "Progress");
    const session = makeSession(progressDir, {
      beats: [
        { time: new Date(2026, 8, 7, 11, 40), type: "milestone", label: "Tests pass" },
      ],
    });
    const originalEntries = structuredClone({
      marks: session.marks,
      beats: session.beats,
    });
    const getSession = () => session;
    const { commands, pi } = createPiHarness();
    registerChronicleExport(pi, getSession);
    const command = getCommand(commands, "chronicle:export");
    const { ctx, notifications } = createContext();
    const filePath = chronicleFilePath(session);

    await command.handler("", ctx);

    assert.deepEqual(notifications, [
      {
        message: `Could not export Chronicle snapshot to ${filePath}. ` +
          "Check the vault path, write permissions, and free space. " +
          "If the file exists, move it aside only if you confirm it is incomplete. " +
          "Then retry /chronicle:export.",
        level: "error",
      },
    ]);
    assert.ok(!existsSync(filePath));
    assert.equal(getSession(), session);
    assert.deepEqual({ marks: session.marks, beats: session.beats }, originalEntries);

    rmSync(blockedParent);
    await command.handler("", ctx);

    assert.deepEqual(notifications.slice(1), [
      { message: SNAPSHOT_SAVED(filePath), level: "info" },
    ]);
    const content = readFileSync(filePath, "utf8");
    assert.match(content, /Started work/);
    assert.match(content, /Tests pass/);
  });

  it("guides recovery from a partial write without ending the session", async (t) => {
    const progressDir = mkdtempSync(join(tmpdir(), "pi-chronicle-export-"));
    t.after(() => rmSync(progressDir, { recursive: true, force: true }));
    const session = makeSession(progressDir, {
      beats: [
        { time: new Date(2026, 8, 7, 11, 40), type: "milestone", label: "Tests pass" },
      ],
    });
    const originalSession = structuredClone(session);
    const filePath = chronicleFilePath(session);
    const { commands, pi } = createPiHarness();
    registerChronicleExport(pi, () => session);
    const command = getCommand(commands, "chronicle:export");
    const { ctx, notifications } = createContext();

    const realWrite = writeFileSync;
    const partialContent = "# Chronicle";
    const write = t.mock.method(fs, "writeFileSync", (path, ...args) => {
      if (path !== filePath) return realWrite(path, ...args);
      realWrite(path, partialContent, "utf8");
      throw Object.assign(new Error("No space left on device"), { code: "ENOSPC" });
    });
    syncBuiltinESMExports();
    try {
      await command.handler("", ctx);
    } finally {
      write.mock.restore();
      syncBuiltinESMExports();
    }

    assert.equal(readFileSync(filePath, "utf8"), partialContent);
    assert.deepEqual(session, originalSession);
    await command.handler("", ctx);
    assert.equal(readFileSync(filePath, "utf8"), partialContent);
    assert.equal(notifications.length, 2);
    assert.equal(notifications[1].level, "warning");
    assert.ok(notifications[1].message.includes(filePath));
    assert.equal(notifications[0].level, "error");
    assert.ok(notifications[0].message.includes(filePath));
    assert.match(notifications[0].message, /move it aside only if you confirm it is incomplete/i);
    assert.match(notifications[0].message, /retry \/chronicle:export/);

    renameSync(filePath, join(progressDir, "incomplete-snapshot.bak"));
    await command.handler("", ctx);

    assert.deepEqual(notifications.slice(2), [
      { message: SNAPSHOT_SAVED(filePath), level: "info" },
    ]);
    const content = readFileSync(filePath, "utf8");
    assert.match(content, /Started work/);
    assert.match(content, /Tests pass/);
    assert.deepEqual(session, originalSession);
  });

  it("fails closed when no active session exists", async () => {
    const { commands, pi } = createPiHarness();
    registerChronicleExport(pi, () => undefined);
    const context = createContext();

    await getCommand(commands, "chronicle:export").handler("", context.ctx);

    assert.deepEqual(context.notifications, [
      { message: NO_ACTIVE_SESSION, level: "warning" },
    ]);
  });

  it("explains repeated export collisions without replacing the checkpoint or ending the session", async (t) => {
    const progressDir = mkdtempSync(join(tmpdir(), "pi-chronicle-export-"));
    t.after(() => rmSync(progressDir, { recursive: true, force: true }));
    const session = makeSession(progressDir);
    const filePath = chronicleFilePath(session);
    const { commands, pi } = createPiHarness();
    registerChronicleExport(pi, () => session);
    const command = getCommand(commands, "chronicle:export");
    const { ctx, notifications } = createContext();

    await command.handler("", ctx);
    assert.equal(notifications[0].level, "info");
    const checkpoint = readFileSync(filePath);
    const originalFiles = readdirSync(progressDir);
    assert.match(checkpoint.toString("utf8"), /Started work/);

    const expectedWarning = {
      level: "warning",
      message: `Chronicle file already exists: ${filePath}. Nothing was replaced; your session is still active. ` +
        "Retrying at this path will hit the same file because the filename comes from the session start time. " +
        "If you need a fresh checkpoint, inspect the existing file first. Only if you own it and choose to free this exact path, " +
        "move the file to a safe location, then retry /chronicle:export.",
    };

    await command.handler("", ctx);
    assert.deepEqual(notifications.slice(1), [expectedWarning]);
    assert.deepEqual(readFileSync(filePath), checkpoint);
    assert.deepEqual(readdirSync(progressDir), originalFiles);

    session.marks.push({ time: new Date(2026, 8, 7, 11, 45), label: "Kept capturing" });
    const sessionAfterCapture = structuredClone(session);
    await command.handler("", ctx);
    assert.deepEqual(notifications.slice(1), [expectedWarning, expectedWarning]);
    assert.deepEqual(readFileSync(filePath), checkpoint);
    assert.deepEqual(readdirSync(progressDir), originalFiles);
    assert.deepEqual(session, sessionAfterCapture);
  });
});

describe("dogfood export checkpoint fixture", () => {
  it("matches vault-ready markdown for a mid-session checkpoint", () => {
    const progressDir = mkdtempSync(join(tmpdir(), "pi-chronicle-export-"));
    const session = {
      name: "2026-06-05",
      project: {
        key: "pi-chronicle",
        progressDir,
      },
      startedAt: new Date(2026, 5, 5, 14, 30),
      marks: [{ time: new Date(2026, 5, 5, 14, 45), label: "CI 緑" }],
      beats: [
        {
          time: new Date(2026, 5, 5, 14, 50),
          type: "milestone",
          label: "auto-release.yml 動作確認",
        },
      ],
    };
    const endedAt = new Date(2026, 5, 5, 15, 10);
    const fixture = readFileSync(
      new URL("./fixtures/dogfood-export-checkpoint.md", import.meta.url),
      "utf8",
    ).replace(/\r\n/g, "\n");

    const result = writeChronicleSnapshot(session, {
      endedAt,
      overwrite: false,
    });

    assert.equal(result.ok, true);
    assert.equal(readFileSync(result.filePath, "utf8"), fixture);
    assert.equal(renderChronicle(session, endedAt), fixture);
  });
});
