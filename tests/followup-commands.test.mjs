import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { registerChronicleDistill } from "../extensions/chronicle-distill.ts";
import { registerChronicleNovel } from "../extensions/chronicle-novel.ts";
import {
  DISTILL_FORMAT_CONTRACTS,
  TIMELINE_ENTRY_CHAR_BUDGET,
  formatFilenameTs,
  pickFreeArtifactPath,
  renderChronicleForPrompt,
  renderDistillPrompt,
  renderKeptArtifactLine,
} from "../lib/prompt.ts";
import {
  EMPTY_SESSION_ENTRIES,
  NO_ACTIVE_SESSION_DISTILL,
  NO_ACTIVE_SESSION_NOVEL,
} from "../lib/session-messages.ts";

const DISTILL_FORMATS = ["flow", "textbook", "essay", "fiction"];

function makeSession(overrides = {}) {
  return {
    name: "Sprint distill",
    project: {
      key: "pi-chronicle",
      progressDir: join("vault", "4_Project", "pi-chronicle", "Progress"),
    },
    startedAt: new Date(2026, 7, 17, 10, 30),
    marks: [
      { time: new Date(2026, 7, 17, 10, 35), label: "Outlined distill prompt" },
    ],
    beats: [
      {
        time: new Date(2026, 7, 17, 10, 40),
        type: "decision",
        label: "Use followUp handoff",
      },
    ],
    ...overrides,
  };
}

function createPiHarness() {
  const commands = new Map();
  const sentMessages = [];
  const pi = {
    registerCommand(name, command) {
      commands.set(name, command);
    },
    sendUserMessage(prompt, options) {
      sentMessages.push({ prompt, options });
    },
  };

  return { commands, sentMessages, pi };
}

function createContext({ selectResult } = {}) {
  const notifications = [];
  let selectCalls = 0;
  const ctx = {
    ui: {
      notify(message, level) {
        notifications.push({ message, level });
      },
      async select(_label, _options) {
        selectCalls += 1;
        return selectResult;
      },
    },
  };

  return {
    ctx,
    notifications,
    get selectCalls() {
      return selectCalls;
    },
  };
}

function getCommand(commands, name) {
  const command = commands.get(name);
  assert.ok(command, `${name} should be registered`);
  return command;
}

describe("chronicle:distill", () => {
  it("keeps localized timeline times and chronological order in the shared prompt", () => {
    const prompt = renderChronicleForPrompt(makeSession({
      marks: [
        { time: new Date(2026, 7, 17, 10, 35), label: "First mark" },
      ],
      beats: [
        {
          time: new Date(2026, 7, 17, 10, 40),
          type: "decision",
          label: "Next decision",
        },
      ],
    }));

    assert.match(prompt, /- 10:35 — mark — First mark/);
    assert.match(prompt, /- 10:40 — beat:decision — Next decision/);
    assert.ok(prompt.indexOf("First mark") < prompt.indexOf("Next decision"));
  });

  it("keeps the no-active-session warning path and does not send a follow-up", async () => {
    const { commands, sentMessages, pi } = createPiHarness();
    registerChronicleDistill(pi, () => undefined);
    const context = createContext();

    await getCommand(commands, "chronicle:distill").handler("", context.ctx);

    assert.deepEqual(context.notifications, [
      { message: NO_ACTIVE_SESSION_DISTILL, level: "warning" },
    ]);
    assert.equal(context.selectCalls, 0);
    assert.equal(sentMessages.length, 0);
  });

  it("warns for an active but empty session and does not send a follow-up", async () => {
    const { commands, sentMessages, pi } = createPiHarness();
    registerChronicleDistill(pi, () => makeSession({ marks: [], beats: [] }));
    const context = createContext();

    await getCommand(commands, "chronicle:distill").handler("", context.ctx);

    assert.deepEqual(context.notifications, [
      { message: EMPTY_SESSION_ENTRIES, level: "warning" },
    ]);
    assert.equal(context.selectCalls, 0);
    assert.equal(sentMessages.length, 0);
  });

  it("treats a cancelled format selection as a no-op", async () => {
    const { commands, sentMessages, pi } = createPiHarness();
    registerChronicleDistill(pi, () => makeSession());
    const context = createContext({ selectResult: undefined });

    await getCommand(commands, "chronicle:distill").handler("", context.ctx);

    assert.equal(context.selectCalls, 1);
    assert.deepEqual(context.notifications, []);
    assert.equal(sentMessages.length, 0);
  });

  for (const format of DISTILL_FORMATS) {
    it(`sends one ${format} follow-up prompt with the required prompt contract`, async () => {
      const session = makeSession();
      const { commands, sentMessages, pi } = createPiHarness();
      registerChronicleDistill(pi, () => session);
      const context = createContext({ selectResult: format });

      await getCommand(commands, "chronicle:distill").handler("", context.ctx);

      assert.equal(sentMessages.length, 1);
      assert.deepEqual(sentMessages[0].options, { deliverAs: "followUp" });
      assert.deepEqual(context.notifications, [
        { message: `Handed off chronicle distill (${format}) generation.`, level: "info" },
      ]);

      const filename = `chronicle-distill-${format}-${formatFilenameTs(session.startedAt)}.md`;
      const outputPath = join(session.project.progressDir, filename);
      const prompt = sentMessages[0].prompt;

      assert.match(prompt, new RegExp(escapeRegex(outputPath)));
      assert.match(prompt, new RegExp(escapeRegex(filename)));
      assert.match(prompt, new RegExp(escapeRegex(DISTILL_FORMAT_CONTRACTS[format])));
      assert.match(prompt, /Markdown/);
      assert.match(prompt, /セッション名: Sprint distill/);
      assert.match(prompt, /プロジェクトキー: pi-chronicle/);
      assert.match(prompt, new RegExp(escapeRegex(`開始時刻: ${session.startedAt.toLocaleString("ja-JP")}`)));
      assert.match(prompt, /マーク数: 1/);
      assert.match(prompt, /ビート数: 1/);
      assert.match(prompt, /mark — Outlined distill prompt/);
      assert.match(prompt, /beat:decision — Use followUp handoff/);
    });
  }
});

describe("chronicle:novel", () => {
  it("keeps the no-active-session warning path and does not send a follow-up", async () => {
    const { commands, sentMessages, pi } = createPiHarness();
    registerChronicleNovel(pi, () => undefined);
    const context = createContext();

    await getCommand(commands, "chronicle:novel").handler("", context.ctx);

    assert.deepEqual(context.notifications, [
      { message: NO_ACTIVE_SESSION_NOVEL, level: "warning" },
    ]);
    assert.doesNotMatch(context.notifications[0].message, /auto-start/);
    assert.equal(sentMessages.length, 0);
  });

  it("still sends a follow-up to write novel-YYYYMMDD-HHmm.md under the project root", async () => {
    const session = makeSession();
    const { commands, sentMessages, pi } = createPiHarness();
    registerChronicleNovel(pi, () => session);
    const context = createContext();

    await getCommand(commands, "chronicle:novel").handler("", context.ctx);

    assert.equal(sentMessages.length, 1);
    assert.deepEqual(sentMessages[0].options, { deliverAs: "followUp" });
    const filename = `novel-${formatFilenameTs(session.startedAt)}.md`;
    const outputPath = join(session.project.progressDir, "..", filename);
    assert.match(sentMessages[0].prompt, new RegExp(escapeRegex(outputPath)));
    assert.doesNotMatch(sentMessages[0].prompt, /chronicle-distill-/);
    assert.match(sentMessages[0].prompt, /Outlined distill prompt/);
    assert.match(sentMessages[0].prompt, /beat:decision — Use followUp handoff/);
    assert.deepEqual(context.notifications, [
      { message: "Generating novel from chronicle…", level: "info" },
    ]);
  });

  it("still skips empty sessions", async () => {
    const { commands, sentMessages, pi } = createPiHarness();
    registerChronicleNovel(pi, () => makeSession({ marks: [], beats: [] }));
    const context = createContext();

    await getCommand(commands, "chronicle:novel").handler("", context.ctx);

    assert.equal(sentMessages.length, 0);
    assert.deepEqual(context.notifications, [
      { message: EMPTY_SESSION_ENTRIES, level: "warning" },
    ]);
  });
});

describe("follow-up prompt bound", () => {
  // Ceiling for a whole follow-up prompt: the rendered-entry budget plus the
  // instructions, session headers, and output-path lines around it.
  const MAX_FOLLOWUP_PROMPT_CHARS = 6000;
  const ENTRY_LINE = /^- \d{2}:\d{2} — (?:mark|beat:\w+) — /;

  function makeLongSession(markCount, beatCount, labelLength) {
    return makeSession({
      marks: Array.from({ length: markCount }, (_, index) => ({
        time: new Date(2026, 7, 17, 10, 30 + index),
        label: `mark ${index} `.padEnd(labelLength, "."),
      })),
      beats: Array.from({ length: beatCount }, (_, index) => ({
        time: new Date(2026, 7, 17, 11, 30 + index),
        type: "decision",
        label: `beat ${index} `.padEnd(labelLength, "."),
      })),
    });
  }

  function entryLines(prompt) {
    return prompt.split("\n").filter((line) => ENTRY_LINE.test(line));
  }

  it("bounds a 1,000-entry distill prompt and names the omitted entries", () => {
    const prompt = renderDistillPrompt(makeLongSession(500, 500, 100), "flow");

    assert.ok(
      prompt.length <= MAX_FOLLOWUP_PROMPT_CHARS,
      `expected at most ${MAX_FOLLOWUP_PROMPT_CHARS} chars, got ${prompt.length}`,
    );

    const kept = entryLines(prompt).length;
    assert.ok(kept > 0, "expected the timeline to keep its earliest entries");
    assert.ok(kept < 1000, `expected a truncated timeline, kept ${kept}`);
    assert.match(prompt, new RegExp(escapeRegex(`以降 ${1000 - kept} 件を省略しました`)));
  });

  it("keeps the rendered timeline entries inside the exported budget", () => {
    const prompt = renderChronicleForPrompt(makeLongSession(500, 500, 100));
    const rendered = entryLines(prompt).join("\n").length;

    assert.ok(
      rendered <= TIMELINE_ENTRY_CHAR_BUDGET,
      `expected at most ${TIMELINE_ENTRY_CHAR_BUDGET} rendered entry chars, got ${rendered}`,
    );
  });

  it("still reports the real mark and beat counts for a truncated session", () => {
    const prompt = renderChronicleForPrompt(makeLongSession(500, 500, 100));

    assert.match(prompt, /マーク数: 500/);
    assert.match(prompt, /ビート数: 500/);
  });

  it("bounds the novel follow-up prompt for a long session", async () => {
    const { commands, sentMessages, pi } = createPiHarness();
    registerChronicleNovel(pi, () => makeLongSession(500, 500, 100));
    const context = createContext();

    await getCommand(commands, "chronicle:novel").handler("", context.ctx);

    assert.equal(sentMessages.length, 1);
    assert.deepEqual(sentMessages[0].options, { deliverAs: "followUp" });
    assert.ok(
      sentMessages[0].prompt.length <= MAX_FOLLOWUP_PROMPT_CHARS,
      `expected at most ${MAX_FOLLOWUP_PROMPT_CHARS} chars, got ${sentMessages[0].prompt.length}`,
    );
    assert.match(sentMessages[0].prompt, /件を省略しました/);
  });

  it("flattens a multi-line label into one entry line", () => {
    const prompt = renderChronicleForPrompt(makeSession({
      marks: [
        {
          time: new Date(2026, 7, 17, 10, 35),
          label: "First line\n### 時系列\n~~~\ninjected fence",
        },
      ],
      beats: [],
    }));

    assert.deepEqual(prompt.split("\n").filter((line) => line.startsWith("- ")), [
      "- 10:35 — mark — First line ### 時系列 ~~~ injected fence",
    ]);
    assert.equal((prompt.match(/^### 時系列$/gm) ?? []).length, 1);
    assert.doesNotMatch(prompt, /^[ \t]*~~~/m);
  });

  it("renders a short session unchanged apart from flattened labels", () => {
    const session = makeSession();
    const prompt = renderChronicleForPrompt(session);

    assert.equal(prompt, [
      "セッション名: Sprint distill",
      "プロジェクトキー: pi-chronicle",
      `開始時刻: ${session.startedAt.toLocaleString("ja-JP")}`,
      "マーク数: 1",
      "ビート数: 1",
      "",
      "### 時系列",
      "- 10:35 — mark — Outlined distill prompt",
      "- 10:40 — beat:decision — Use followUp handoff",
    ].join("\n"));
    assert.doesNotMatch(prompt, /省略しました/);
  });

  it("keeps the empty-timeline fallback without a truncation line", () => {
    const prompt = renderChronicleForPrompt(makeSession({ marks: [], beats: [] }));

    assert.match(prompt, /- \(no marks or beats\)$/);
    assert.doesNotMatch(prompt, /省略しました/);
  });
});

describe("follow-up artifact collisions", () => {
  const MAX_FOLLOWUP_PROMPT_CHARS = 6000;

  async function withTempDir(run) {
    const dir = mkdtempSync(join(tmpdir(), "chronicle-followup-"));
    try {
      await run(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  function occupy(dir, filename) {
    writeFileSync(join(dir, filename), "earlier artifact", "utf8");
  }

  function makeLongSession(progressDir) {
    return makeSession({
      project: { key: "pi-chronicle", progressDir },
      marks: Array.from({ length: 500 }, (_, index) => ({
        time: new Date(2026, 7, 17, 10, 30 + index),
        label: `mark ${index} `.padEnd(100, "."),
      })),
      beats: Array.from({ length: 500 }, (_, index) => ({
        time: new Date(2026, 7, 17, 11, 30 + index),
        type: "decision",
        label: `beat ${index} `.padEnd(100, "."),
      })),
    });
  }

  it("pickFreeArtifactPath only checks existence and writes nothing", async () => {
    await withTempDir((dir) => {
      assert.deepEqual(pickFreeArtifactPath(dir, "artifact"), {
        outputPath: join(dir, "artifact.md"),
        filename: "artifact.md",
      });
      assert.deepEqual(readdirSync(dir), []);

      occupy(dir, "artifact.md");
      assert.deepEqual(pickFreeArtifactPath(dir, "artifact"), {
        outputPath: join(dir, "artifact-2.md"),
        filename: "artifact-2.md",
        keptExistingPath: join(dir, "artifact.md"),
      });
      assert.deepEqual(readdirSync(dir), ["artifact.md"]);

      occupy(dir, "artifact-2.md");
      assert.deepEqual(pickFreeArtifactPath(dir, "artifact"), {
        outputPath: join(dir, "artifact-3.md"),
        filename: "artifact-3.md",
        keptExistingPath: join(dir, "artifact.md"),
      });
      assert.deepEqual(readdirSync(dir).sort(), ["artifact-2.md", "artifact.md"]);
    });
  });

  it("pickFreeArtifactPath works for a directory that does not exist yet", async () => {
    await withTempDir((dir) => {
      const missingDir = join(dir, "Progress");
      assert.deepEqual(pickFreeArtifactPath(missingDir, "artifact"), {
        outputPath: join(missingDir, "artifact.md"),
        filename: "artifact.md",
      });
      assert.deepEqual(readdirSync(dir), []);
    });
  });

  it("distill names the unsuffixed path when no artifact exists", async () => {
    await withTempDir((dir) => {
      const session = makeSession({
        project: { key: "pi-chronicle", progressDir: dir },
      });
      const filename = `chronicle-distill-flow-${formatFilenameTs(session.startedAt)}.md`;
      const prompt = renderDistillPrompt(session, "flow");

      assert.match(prompt, new RegExp(escapeRegex(`出力ファイル: ${join(dir, filename)}`)));
      assert.match(prompt, new RegExp(escapeRegex(`推奨ファイル名: ${filename}`)));
      assert.doesNotMatch(prompt, /既存の成果物/);
      assert.deepEqual(readdirSync(dir), []);
    });
  });

  it("distill keeps the earlier artifact and moves to -2, then -3", async () => {
    await withTempDir(async (dir) => {
      const session = makeSession({
        project: { key: "pi-chronicle", progressDir: dir },
      });
      const base = `chronicle-distill-flow-${formatFilenameTs(session.startedAt)}`;
      occupy(dir, `${base}.md`);

      const { commands, sentMessages, pi } = createPiHarness();
      registerChronicleDistill(pi, () => session);
      const context = createContext({ selectResult: "flow" });
      await getCommand(commands, "chronicle:distill").handler("", context.ctx);

      assert.equal(sentMessages.length, 1);
      const prompt = sentMessages[0].prompt;
      assert.match(prompt, new RegExp(escapeRegex(`出力ファイル: ${join(dir, `${base}-2.md`)}`)));
      assert.match(prompt, new RegExp(escapeRegex(`推奨ファイル名: ${base}-2.md`)));
      assert.match(prompt, new RegExp(escapeRegex(renderKeptArtifactLine(join(dir, `${base}.md`)))));
      assert.deepEqual(readdirSync(dir), [`${base}.md`]);

      occupy(dir, `${base}-2.md`);
      const second = renderDistillPrompt(session, "flow");
      assert.match(second, new RegExp(escapeRegex(`出力ファイル: ${join(dir, `${base}-3.md`)}`)));
      assert.match(second, new RegExp(escapeRegex(renderKeptArtifactLine(join(dir, `${base}.md`)))));
      assert.deepEqual(readdirSync(dir).sort(), [`${base}-2.md`, `${base}.md`]);
    });
  });

  it("novel names the unsuffixed project-root path when no artifact exists", async () => {
    await withTempDir(async (dir) => {
      const session = makeSession({
        project: { key: "pi-chronicle", progressDir: join(dir, "Progress") },
      });
      const { commands, sentMessages, pi } = createPiHarness();
      registerChronicleNovel(pi, () => session);
      await getCommand(commands, "chronicle:novel").handler("", createContext().ctx);

      const filename = `novel-${formatFilenameTs(session.startedAt)}.md`;
      assert.equal(sentMessages.length, 1);
      assert.match(sentMessages[0].prompt, new RegExp(escapeRegex(`出力ファイル: ${join(dir, filename)}`)));
      assert.doesNotMatch(sentMessages[0].prompt, /既存の成果物/);
      assert.deepEqual(readdirSync(dir), []);
    });
  });

  it("novel keeps the earlier story and moves to -2, then -3", async () => {
    await withTempDir(async (dir) => {
      const session = makeSession({
        project: { key: "pi-chronicle", progressDir: join(dir, "Progress") },
      });
      const base = `novel-${formatFilenameTs(session.startedAt)}`;
      occupy(dir, `${base}.md`);

      const { commands, sentMessages, pi } = createPiHarness();
      registerChronicleNovel(pi, () => session);
      await getCommand(commands, "chronicle:novel").handler("", createContext().ctx);

      assert.equal(sentMessages.length, 1);
      const prompt = sentMessages[0].prompt;
      assert.match(prompt, new RegExp(escapeRegex(`出力ファイル: ${join(dir, `${base}-2.md`)}`)));
      assert.match(prompt, new RegExp(escapeRegex(renderKeptArtifactLine(join(dir, `${base}.md`)))));
      assert.deepEqual(readdirSync(dir), [`${base}.md`]);

      occupy(dir, `${base}-2.md`);
      await getCommand(commands, "chronicle:novel").handler("", createContext().ctx);
      assert.equal(sentMessages.length, 2);
      assert.match(sentMessages[1].prompt, new RegExp(escapeRegex(`出力ファイル: ${join(dir, `${base}-3.md`)}`)));
      assert.match(sentMessages[1].prompt, new RegExp(escapeRegex(renderKeptArtifactLine(join(dir, `${base}.md`)))));
      assert.deepEqual(readdirSync(dir).sort(), [`${base}-2.md`, `${base}.md`]);
    });
  });

  it("keeps a collision distill prompt bounded with flattened one-line entries", async () => {
    await withTempDir((dir) => {
      const session = makeLongSession(dir);
      const base = `chronicle-distill-flow-${formatFilenameTs(session.startedAt)}`;
      occupy(dir, `${base}.md`);
      occupy(dir, `${base}-2.md`);

      const prompt = renderDistillPrompt(session, "flow");
      assert.ok(
        prompt.length <= MAX_FOLLOWUP_PROMPT_CHARS,
        `expected at most ${MAX_FOLLOWUP_PROMPT_CHARS} chars, got ${prompt.length}`,
      );
      assert.match(prompt, new RegExp(escapeRegex(`出力ファイル: ${join(dir, `${base}-3.md`)}`)));
      assert.match(prompt, new RegExp(escapeRegex(renderKeptArtifactLine(join(dir, `${base}.md`)))));
      assert.match(prompt, /件を省略しました/);
      assert.equal((prompt.match(/^### 時系列$/gm) ?? []).length, 1);
    });
  });

  it("keeps a collision novel prompt bounded with flattened one-line entries", async () => {
    await withTempDir(async (dir) => {
      const session = makeLongSession(join(dir, "Progress"));
      const base = `novel-${formatFilenameTs(session.startedAt)}`;
      occupy(dir, `${base}.md`);

      const { commands, sentMessages, pi } = createPiHarness();
      registerChronicleNovel(pi, () => session);
      await getCommand(commands, "chronicle:novel").handler("", createContext().ctx);

      assert.equal(sentMessages.length, 1);
      const prompt = sentMessages[0].prompt;
      assert.ok(
        prompt.length <= MAX_FOLLOWUP_PROMPT_CHARS,
        `expected at most ${MAX_FOLLOWUP_PROMPT_CHARS} chars, got ${prompt.length}`,
      );
      assert.match(prompt, new RegExp(escapeRegex(`出力ファイル: ${join(dir, `${base}-2.md`)}`)));
      assert.match(prompt, /件を省略しました/);
      assert.equal((prompt.match(/^### 時系列$/gm) ?? []).length, 1);
    });
  });
});

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
