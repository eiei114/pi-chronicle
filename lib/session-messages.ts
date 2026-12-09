/** Shown when getSession() returns undefined (session ended or not started yet). */
export const NO_ACTIVE_SESSION =
  "No active session. Sessions auto-start when Pi loads.";

/** Shown when a session exists but has no marks or beats recorded yet. */
export const EMPTY_SESSION_ENTRIES =
  "Session has no marks or beats yet. Record entries with /chronicle:mark or /chronicle:beat first.";

/** Distill-specific variant of the no-active-session guard. */
export const NO_ACTIVE_SESSION_DISTILL = "No active session to distill.";

/** Novel-specific variant of the no-active-session guard. */
export const NO_ACTIVE_SESSION_NOVEL = "No active session to turn into a novel.";

export function SNAPSHOT_SAVED(filePath: string): string {
  return `Chronicle snapshot saved: ${filePath}`;
}

export function SNAPSHOT_ALREADY_EXISTS(filePath: string): string {
  return `Chronicle file already exists: ${filePath}. Nothing was replaced; your session is still active. ` +
    "Retrying at this path will hit the same file because the filename comes from the session start time. " +
    "If you need a fresh checkpoint, inspect the existing file first. Only if you own it and choose to free this exact path, " +
    "move the file to a safe location, then retry /chronicle:export.";
}
