# Chronicle format

Pi Chronicle writes session snapshots as Markdown under each project's `Progress/` folder.

## File naming

Both `/chronicle:export` and `/chronicle:end` use the same deterministic filename derived from the session start time:

```text
Progress/chronicle-YYYYMMDD-HHmm.md
```

Example vault path:

```text
vault/4_Project/pi-chronicle/Progress/chronicle-20260605-1430.md
```

## Markdown structure

The renderer keeps these headings stable so chronicle files can be searched or processed by other tools:

```markdown
# Chronicle — <session name>
started: YYYY-MM-DD HH:MM
ended: YYYY-MM-DD HH:MM

## Marks
- HH:MM — label

## Beats
### HH:MM · type · label

## Closing
optional closing note
```

- **Title:** `# Chronicle — <session name>` uses the session name verbatim.
- **Marks:** each timestamped label is `- HH:MM — label`.
- **Beats:** each typed entry (`decision`, `blocker`, `milestone`, `try`, or `revert`) is `### HH:MM · type · label`.
- **Labels:** mark and beat labels are single-line. Before storing, Pi Chronicle collapses every whitespace run (including newlines and tabs) and control character to a single space, then trims. An empty label after normalization is treated as a cancelled capture (nothing is recorded). A label longer than 300 Unicode code points is cut to 300 code points on a code-point boundary and a trailing `…` is appended.
- **Closing:** `## Closing` is written only when `/chronicle:end` receives a non-empty closing note. `/chronicle:export` never writes it.
- **Empty fields:** `## Marks` and `## Beats` are always emitted. With no entries, each heading is followed by an empty line; no placeholder list item is generated. The `started:` and `ended:` fields are always emitted.
- **Links:** the renderer does not create links or escape labels. Markdown link syntax entered in a label or closing note is preserved verbatim.
- **`ended:` timestamp** records when the file was written. For `/chronicle:export`, it is the snapshot time — the session stays active and may continue after export. For `/chronicle:end`, it is the session finish time.

## Export vs end

| | `/chronicle:export` | `/chronicle:end` |
|---|---|---|
| Session | stays active | ends (cleared) |
| Closing note | none | optional prompt |
| Existing file | **refuses** (fail closed) | **overwrites** |
| Use when | checkpoint mid-session | finalize and close |
| Empty session | warns (no marks or beats) | allowed (writes empty sections) |

**Recommendation:** Use `/chronicle:export` for a vault-ready checkpoint and keep capturing. Use `/chronicle:end` only when you're ready to finalize and close the session and accept replacing any file at that destination.

## Overwrite rules

- If `Progress/chronicle-YYYYMMDD-HHmm.md` already exists, `/chronicle:export` warns, replaces nothing, and leaves the session active. The filename comes from the session start time, so retrying at the same destination while it's occupied will warn again, even after recording more entries.
- If you need a fresh checkpoint, inspect the existing file first. Only if you own it and choose to free that exact path, move it to a safe location to preserve it, then retry `/chronicle:export`. Copying the file alone does not free the path. If you don't own the file, leave it in place; you can keep capturing without exporting again.
- `/chronicle:end` is for finalization, not collision recovery. It can replace the file at the same destination and closes the session on success.
- That replacement is atomic: `/chronicle:end` writes the final markdown to a temporary file in the same `Progress/` folder and renames it over the destination, so the file at that path is either the previous version or the new one, never a truncated mix. A save that fails before the rename leaves the previous file byte-identical and removes the temporary file.
- Canceling the `/chronicle:end` closing-note prompt writes nothing: any existing file at that destination stays byte-identical and the session stays active. An empty answer is not a cancel — it finalizes and overwrites with no `## Closing` section.
- Historical chronicle files from earlier sessions (different start times) are never touched by either command.

## Follow-up artifacts

The `/chronicle:distill` and `/chronicle:novel` handoffs follow a keep-existing rule instead of fail-closed or overwrite: if an artifact already exists at the deterministic path (`Progress/chronicle-distill-<format>-YYYYMMDD-HHmm.md` or `novel-YYYYMMDD-HHmm.md`), the prompt recommends the first free suffixed path (`<base>-2.md`, then `<base>-3.md`, …) and states that the earlier artifact at the base path must be kept — the agent is told never to delete or overwrite it. The path choice only checks existence; Pi Chronicle creates no file and writes nothing itself. With no existing artifact, the unsuffixed path is recommended as before.

See [`examples.md`](examples.md) for a full vault workflow example.
