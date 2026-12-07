import { existsSync } from "node:fs";
import { join } from "node:path";
import type { ChronicleSession, DistillType } from "./session.ts";

export const DISTILL_FORMAT_CONTRACTS = {
  flow: "chronological work flow, decisions, blockers, reverts, milestones, and next action.",
  textbook: "learner-facing explanation with background, steps, cautions, and terms.",
  essay: "reflective prose about what changed, why, and what was learned.",
  fiction: "short narrative entrypoint aligned with /chronicle:novel, but reached through the distill format chooser.",
} satisfies Record<DistillType, string>;

/**
 * Upper bound for the rendered timeline entries inside a follow-up prompt.
 *
 * `/chronicle:distill` and `/chronicle:novel` hand this text to the model as one
 * follow-up message, so a long session must not produce an unbounded prompt. The
 * session headers keep reporting the real mark/beat counts; only the entry list
 * is capped, and the dropped entries are named on a single truncation line.
 */
export const TIMELINE_ENTRY_CHAR_BUDGET = 3000;

const promptTimeFormatter = new Intl.DateTimeFormat("ja-JP", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function hasChronicleEntries(session: ChronicleSession): boolean {
  return session.marks.length > 0 || session.beats.length > 0;
}

export function formatFilenameTs(date: Date): string {
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const h = String(date.getHours()).padStart(2, "0");
  const mi = String(date.getMinutes()).padStart(2, "0");
  return `${y}${mo}${d}-${h}${mi}`;
}

export type FreeArtifactPath = {
  outputPath: string;
  filename: string;
  /** Set only when a suffix was needed: the earlier artifact to keep untouched. */
  keptExistingPath?: string;
};

/**
 * Pick the first free follow-up artifact path: `<base>.md`, then `<base>-2.md`,
 * `<base>-3.md`, … Only checks existence; creates no directory and writes no file.
 */
export function pickFreeArtifactPath(dir: string, base: string): FreeArtifactPath {
  const basePath = join(dir, `${base}.md`);
  if (!existsSync(basePath)) {
    return { outputPath: basePath, filename: `${base}.md` };
  }
  for (let suffix = 2; ; suffix += 1) {
    const filename = `${base}-${suffix}.md`;
    const outputPath = join(dir, filename);
    if (!existsSync(outputPath)) {
      return { outputPath, filename, keptExistingPath: basePath };
    }
  }
}

/** One prompt line telling the agent to keep the earlier artifact in place. */
export function renderKeptArtifactLine(keptExistingPath: string): string {
  return `既存の成果物 ${keptExistingPath} はそのまま残してください。削除や上書きはしないでください。`;
}

export function renderChronicleForPrompt(session: ChronicleSession): string {
  const lines: string[] = [];

  lines.push(`セッション名: ${session.name}`);
  lines.push(`プロジェクトキー: ${session.project.key}`);
  lines.push(`開始時刻: ${session.startedAt.toLocaleString("ja-JP")}`);
  lines.push(`マーク数: ${session.marks.length}`);
  lines.push(`ビート数: ${session.beats.length}`);
  lines.push("");
  lines.push("### 時系列");

  const entries = [
    ...session.marks.map((mark, index) => ({
      kind: "mark" as const,
      time: mark.time,
      label: mark.label,
      index,
    })),
    ...session.beats.map((beat, index) => ({
      kind: "beat" as const,
      time: beat.time,
      type: beat.type,
      label: beat.label,
      index: session.marks.length + index,
    })),
  ].sort((a, b) => {
    const byTime = a.time.getTime() - b.time.getTime();
    return byTime === 0 ? a.index - b.index : byTime;
  });

  if (entries.length === 0) {
    lines.push("- (no marks or beats)");
  } else {
    let usedChars = 0;
    let kept = 0;
    for (const entry of entries) {
      const label = flattenLabel(entry.label);
      const line =
        entry.kind === "mark"
          ? `- ${formatPromptTime(entry.time)} — mark — ${label}`
          : `- ${formatPromptTime(entry.time)} — beat:${entry.type} — ${label}`;
      // +1 for the newline that separates this entry from the previous one.
      const cost = line.length + (kept > 0 ? 1 : 0);
      if (usedChars + cost > TIMELINE_ENTRY_CHAR_BUDGET) break;
      lines.push(line);
      usedChars += cost;
      kept += 1;
    }

    const omitted = entries.length - kept;
    if (omitted > 0) {
      lines.push(
        `- (時系列 ${TIMELINE_ENTRY_CHAR_BUDGET} 文字の予算を超過したため、以降 ${omitted} 件を省略しました)`,
      );
    }
  }

  return lines.join("\n");
}

/** Keep one entry on one timeline line, so a label cannot inject headings or fences. */
function flattenLabel(label: string): string {
  return label.replace(/\s+/g, " ").trim();
}

export function renderDistillPrompt(
  session: ChronicleSession,
  format: DistillType,
): string {
  const base = `chronicle-distill-${format}-${formatFilenameTs(session.startedAt)}`;
  const { outputPath, filename, keptExistingPath } = pickFreeArtifactPath(
    session.project.progressDir,
    base,
  );

  return [
    "以下の作業セッション記録を元に、再利用できるMarkdown成果物を1つ作成してください。",
    "Pi Chronicleの記録だけを根拠にし、足りない情報は推測で断定しないでください。",
    "",
    `出力ファイル: ${outputPath}`,
    `推奨ファイル名: ${filename}`,
    ...(keptExistingPath ? [renderKeptArtifactLine(keptExistingPath)] : []),
    "出力形式: Markdown。見出し・段落・箇条書きを使い、Markdown本文だけを作成してください。",
    "",
    "## 選択フォーマット",
    `format: ${format}`,
    `フォーマット契約: ${DISTILL_FORMAT_CONTRACTS[format]}`,
    "",
    "## セッション記録",
    "",
    renderChronicleForPrompt(session),
  ].join("\n");
}

function formatPromptTime(date: Date): string {
  return promptTimeFormatter.format(date);
}
