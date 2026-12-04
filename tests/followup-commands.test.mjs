import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { registerChronicleDistill } from "../extensions/chronicle-distill.ts";
import { registerChronicleNovel } from "../extensions/chronicle-novel.ts";
import {
  DISTILL_FORMAT_CONTRACTS,
  TIMELINE_ENTRY_CHAR_BUDGET,
  formatFilenameTs,
  renderChronicleForPrompt,
  renderDistillPrompt,
} from "../lib/prompt.ts";
import {
  EMPTY_SESSION_ENTRIES,
  NO_ACTIVE_SESSION,
  NO_ACTIVE_SESSION_DISTILL,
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
      { message: NO_ACTIVE_SESSION, level: "warning" },
    ]);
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

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
