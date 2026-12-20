import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs, {
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename, dirname, join } from "node:path";
import { tmpdir } from "node:os";
import {
  chronicleFilePath,
  writeChronicleSnapshot,
} from "../lib/chronicle-output.ts";
import { renderChronicle } from "../lib/render-chronicle.ts";

function makeSession(progressDir, overrides = {}) {
  return {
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
    ...overrides,
  };
}

describe("writeChronicleSnapshot", () => {
  it("writes markdown when overwrite is allowed", () => {
    const progressDir = mkdtempSync(join(tmpdir(), "pi-chronicle-output-"));
    const session = makeSession(progressDir);
    const endedAt = new Date(2026, 5, 5, 15, 10);

    const result = writeChronicleSnapshot(session, {
      endedAt,
      overwrite: true,
    });

    assert.equal(result.ok, true);
    assert.equal(
      readFileSync(result.filePath, "utf8"),
      renderChronicle(session, endedAt),
    );
  });

  it("refuses to overwrite when overwrite is false and file exists", () => {
    const progressDir = mkdtempSync(join(tmpdir(), "pi-chronicle-output-"));
    const session = makeSession(progressDir);
    const filePath = chronicleFilePath(session);
    const existingContent = "existing snapshot";
    writeFileSync(filePath, existingContent, "utf8");

    const result = writeChronicleSnapshot(session, {
      endedAt: new Date(2026, 5, 5, 15, 10),
      overwrite: false,
    });

    assert.deepEqual(result, {
      ok: false,
      reason: "FILE_EXISTS",
      filePath,
    });
    assert.equal(readFileSync(filePath, "utf8"), existingContent);
  });

  it("preserves a snapshot claimed at write time", (t) => {
    const progressDir = mkdtempSync(join(tmpdir(), "pi-chronicle-output-"));
    t.after(() => rmSync(progressDir, { recursive: true, force: true }));
    const session = makeSession(progressDir);
    const filePath = chronicleFilePath(session);
    const competingSnapshot = "snapshot from another session";
    const realWrite = writeFileSync;
    const write = t.mock.method(fs, "writeFileSync", (path, ...args) => {
      // Claim the destination immediately before the writer's real filesystem call.
      if (path === filePath) {
        realWrite(path, competingSnapshot, { encoding: "utf8", flag: "wx" });
      }
      return realWrite(path, ...args);
    });
    syncBuiltinESMExports();
    try {
      assert.deepEqual(writeChronicleSnapshot(session, {
        endedAt: new Date(2026, 5, 5, 15, 10),
        overwrite: false,
      }), { ok: false, reason: "FILE_EXISTS", filePath });
      assert.equal(readFileSync(filePath, "utf8"), competingSnapshot);
    } finally {
      write.mock.restore();
      syncBuiltinESMExports();
    }
  });

  it("overwrites when overwrite is true even if file exists", () => {
    const progressDir = mkdtempSync(join(tmpdir(), "pi-chronicle-output-"));
    const session = makeSession(progressDir);
    const filePath = chronicleFilePath(session);
    writeFileSync(filePath, "stale export", "utf8");
    const endedAt = new Date(2026, 5, 5, 16, 15);
    const closingNote = "初回リリース完了";

    const result = writeChronicleSnapshot(session, {
      endedAt,
      closingNote,
      overwrite: true,
    });

    assert.equal(result.ok, true);
    const content = readFileSync(filePath, "utf8");
    assert.match(content, /## Closing/);
    assert.match(content, /初回リリース完了/);
    assert.doesNotMatch(content, /stale export/);
  });

  it("creates a new snapshot and its Progress directory without overwrite", (t) => {
    const root = mkdtempSync(join(tmpdir(), "pi-chronicle-output-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const progressDir = join(root, "Progress");
    const session = makeSession(progressDir);
    const endedAt = new Date(2026, 5, 5, 15, 10);

    const result = writeChronicleSnapshot(session, {
      endedAt,
      overwrite: false,
    });

    const filePath = join(progressDir, "chronicle-20260605-1430.md");
    assert.deepEqual(result, { ok: true, filePath });
    assert.equal(readFileSync(filePath, "utf8"), renderChronicle(session, endedAt));
  });

  it("replaces an existing chronicle through a temporary sibling in the same directory", (t) => {
    const progressDir = mkdtempSync(join(tmpdir(), "pi-chronicle-output-"));
    t.after(() => rmSync(progressDir, { recursive: true, force: true }));
    const session = makeSession(progressDir);
    const filePath = chronicleFilePath(session);
    writeFileSync(filePath, "earlier export snapshot", "utf8");
    const endedAt = new Date(2026, 5, 5, 15, 10);
    const renames = [];
    const realRename = renameSync;
    const rename = t.mock.method(fs, "renameSync", (from, to) => {
      renames.push({ from, to });
      return realRename(from, to);
    });
    syncBuiltinESMExports();
    try {
      const result = writeChronicleSnapshot(session, { endedAt, overwrite: true });

      assert.equal(result.ok, true);
      assert.equal(
        readFileSync(filePath, "utf8"),
        renderChronicle(session, endedAt),
      );
      assert.equal(renames.length, 1);
      assert.equal(renames[0].to, filePath);
      assert.equal(dirname(renames[0].from), progressDir);
      assert.match(
        basename(renames[0].from),
        /^chronicle-20260605-1430\.md\.\d+-[0-9a-f]{12}\.tmp$/,
      );
      assert.deepEqual(readdirSync(progressDir), [basename(filePath)]);
    } finally {
      rename.mock.restore();
      syncBuiltinESMExports();
    }
  });

  it("keeps the previous chronicle byte-for-byte when the replace step fails", (t) => {
    const progressDir = mkdtempSync(join(tmpdir(), "pi-chronicle-output-"));
    t.after(() => rmSync(progressDir, { recursive: true, force: true }));
    const session = makeSession(progressDir);
    const filePath = chronicleFilePath(session);
    const previous = Buffer.from("# Chronicle — 2026-06-05\n\nwritten before the failure\n");
    writeFileSync(filePath, previous);
    const rename = t.mock.method(fs, "renameSync", () => {
      throw Object.assign(new Error("No space left on device"), { code: "ENOSPC" });
    });
    syncBuiltinESMExports();
    try {
      assert.throws(
        () => writeChronicleSnapshot(session, {
          endedAt: new Date(2026, 5, 5, 15, 10),
          overwrite: true,
        }),
        { code: "ENOSPC" },
      );
      assert.deepEqual(readFileSync(filePath), previous);
      assert.deepEqual(readdirSync(progressDir), [basename(filePath)]);
    } finally {
      rename.mock.restore();
      syncBuiltinESMExports();
    }
  });

  it("removes the temporary sibling when the temporary write fails", (t) => {
    const progressDir = mkdtempSync(join(tmpdir(), "pi-chronicle-output-"));
    t.after(() => rmSync(progressDir, { recursive: true, force: true }));
    const session = makeSession(progressDir);
    const filePath = chronicleFilePath(session);
    const previous = "earlier export snapshot";
    writeFileSync(filePath, previous, "utf8");
    const realWrite = writeFileSync;
    const write = t.mock.method(fs, "writeFileSync", (path, ...args) => {
      if (String(path).endsWith(".tmp")) {
        throw Object.assign(new Error("No space left on device"), { code: "ENOSPC" });
      }
      return realWrite(path, ...args);
    });
    syncBuiltinESMExports();
    try {
      assert.throws(
        () => writeChronicleSnapshot(session, {
          endedAt: new Date(2026, 5, 5, 15, 10),
          overwrite: true,
        }),
        { code: "ENOSPC" },
      );
      assert.equal(readFileSync(filePath, "utf8"), previous);
      assert.deepEqual(readdirSync(progressDir), [basename(filePath)]);
    } finally {
      write.mock.restore();
      syncBuiltinESMExports();
    }
  });

  it("leaves no temporary sibling behind when it refuses to overwrite", (t) => {
    const progressDir = mkdtempSync(join(tmpdir(), "pi-chronicle-output-"));
    t.after(() => rmSync(progressDir, { recursive: true, force: true }));
    const session = makeSession(progressDir);
    const filePath = chronicleFilePath(session);
    writeFileSync(filePath, "existing snapshot", "utf8");

    const result = writeChronicleSnapshot(session, {
      endedAt: new Date(2026, 5, 5, 15, 10),
      overwrite: false,
    });

    assert.deepEqual(result, { ok: false, reason: "FILE_EXISTS", filePath });
    assert.deepEqual(readdirSync(progressDir), [basename(filePath)]);
  });
});
