import { randomBytes } from "node:crypto";
import { renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ChronicleSession } from "./session.ts";
import { renderChronicle } from "./render-chronicle.ts";
import { ensureDir } from "./project.ts";
import { formatFilenameTs } from "./prompt.ts";

export function chronicleFilename(startedAt: Date): string {
  return `chronicle-${formatFilenameTs(startedAt)}.md`;
}

export function chronicleFilePath(session: ChronicleSession): string {
  return join(session.project.progressDir, chronicleFilename(session.startedAt));
}

export type WriteChronicleResult =
  | { ok: true; filePath: string }
  | { ok: false; reason: "FILE_EXISTS"; filePath: string };

export function writeChronicleSnapshot(
  session: ChronicleSession,
  options: {
    endedAt: Date;
    closingNote?: string;
    overwrite: boolean;
  },
): WriteChronicleResult {
  const filePath = chronicleFilePath(session);

  ensureDir(session.project.progressDir);

  const md = renderChronicle(
    session,
    options.endedAt,
    options.closingNote,
  );

  if (!options.overwrite) {
    // `wx` claims a free destination and never opens an existing file, so there
    // is nothing to truncate and no temporary sibling to clean up.
    try {
      writeFileSync(filePath, md, { encoding: "utf-8", flag: "wx" });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") {
        return { ok: false, reason: "FILE_EXISTS", filePath };
      }
      throw err;
    }
    return { ok: true, filePath };
  }

  // Replace through a temporary sibling in the same directory, so the rename
  // stays on one filesystem and every failure before it leaves the previous
  // chronicle byte-for-byte intact.
  const tempPath = `${filePath}.${process.pid}-${randomBytes(6).toString("hex")}.tmp`;
  try {
    writeFileSync(tempPath, md, { encoding: "utf-8" });
    renameSync(tempPath, filePath);
  } finally {
    try {
      unlinkSync(tempPath);
    } catch {
      // Renamed away or never written: nothing left to remove.
    }
  }
  return { ok: true, filePath };
}
