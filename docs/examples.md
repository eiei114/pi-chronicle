# Examples

## Quick session workflow

Session auto-starts when Pi loads — no start command needed.

```text
/chronicle:mark    → enter "CI 緑"
/chronicle:beat    → select "milestone" → enter "auto-release.yml 動作確認"
/chronicle:beat    → select "blocker" → enter "npm provenance 設定不明"
/chronicle:mark    → enter "Trusted Publishing 解決"
/chronicle:export  → writes a mid-session snapshot without closing
/chronicle:end     → enter "初回リリース完了" → writes chronicle md
```

## Export snapshot (mid-session checkpoint)

Use `/chronicle:export` to checkpoint the current session without ending it. The snapshot uses the same `Progress/chronicle-YYYYMMDD-HHmm.md` naming as `/chronicle:end`, but export refuses to overwrite an existing file and leaves the session active.

```text
/chronicle:mark    → enter "CI 緑"
/chronicle:beat    → select "milestone" → enter "auto-release.yml 動作確認"
/chronicle:export  → writes Progress/chronicle-20260605-1430.md (session continues)
/chronicle:mark    → enter "Trusted Publishing 解決"
/chronicle:end     → enter "初回リリース完了" → overwrites the same file and ends session
```

Vault example path:

```text
vault/4_Project/pi-chronicle/Progress/chronicle-20260605-1430.md
```

See [`chronicle-format.md`](chronicle-format.md) for export vs end overwrite rules.

The export snapshot's `ended:` line is the checkpoint write time, not a session finish. The session stays active until `/chronicle:end`.

Canceling the `/chronicle:end` closing-note prompt leaves the export snapshot untouched and the session active, so you can keep capturing or retry `/chronicle:end` later. Submitting an empty note still finalizes and overwrites the file without a `## Closing` section.

## Output file

```markdown
# Chronicle — 2026-06-05
started: 2026-06-05 14:30
ended: 2026-06-05 16:15

## Marks
- 14:45 — CI 緑
- 15:30 — Trusted Publishing 解決

## Beats
### 14:50 · milestone · auto-release.yml 動作確認
### 15:00 · blocker · npm provenance 設定不明

## Closing
初回リリース完了
```

## Distill follow-up artifact

Use `/chronicle:distill` while a session still has marks or beats. Pi Chronicle renders a bounded follow-up prompt; the follow-up agent writes one reusable Markdown artifact under the project's `Progress/` folder.

```text
/chronicle:mark    → enter "CI 緑"
/chronicle:beat    → select "decision" → enter "Trusted Publishing の明示 dispatch を維持"
/chronicle:beat    → select "blocker" → enter "npm provenance 設定確認が未完"
/chronicle:distill → select "flow" → sends a follow-up prompt for Progress/chronicle-distill-flow-20260605-1430.md
```

The format chooser offers the four shipped formats, and the prompt carries the matching format contract:

- `flow` — chronological work flow, decisions, blockers, reverts, milestones, and next action
- `textbook` — learner-facing explanation with background, steps, cautions, and terms
- `essay` — reflective prose about what changed, why, and what was learned
- `fiction` — short narrative entrypoint aligned with `/chronicle:novel`, but reached from the format chooser

`/chronicle:distill` calls no LLM directly and synchronously writes no file — it hands the rendered prompt to Pi. Canceling the format chooser is a no-op; with no active session, or a session that has no marks or beats yet, it warns instead.

The follow-up prompt includes the session name, project key, start time, mark count, beat count, and chronological entries such as:

```markdown
### 時系列
- 14:45 — mark — CI 緑
- 14:50 — beat:decision — Trusted Publishing の明示 dispatch を維持
- 15:00 — beat:blocker — npm provenance 設定確認が未完
```

The follow-up agent then writes one Markdown artifact that satisfies the chosen format's contract, grounded only in the recorded marks and beats.

Running `/chronicle:distill flow` again in the same session keeps the first artifact: the prompt recommends `Progress/chronicle-distill-flow-20260605-1430-2.md` (then `-3.md`, … for the first free path) and states that the earlier artifact at the unsuffixed path must be kept, not deleted or overwritten.

## Novel follow-up

Use `/chronicle:novel` while a session still has marks or beats. Pi Chronicle renders a bounded follow-up prompt; the follow-up agent writes one short-novel Markdown file in the project root.

```text
/chronicle:mark    → enter "CI 緑"
/chronicle:beat    → select "milestone" → enter "auto-release.yml 動作確認"
/chronicle:novel   → sends a follow-up prompt for novel-20260605-1430.md in the project root
```

The follow-up prompt includes the session chronicle text rendered from marks and beats. No active session or an empty session (no marks or beats yet) produces a warning instead — sessions auto-start when Pi loads.

Repeating `/chronicle:novel` in the same session keeps the earlier story: the prompt asks for `novel-20260605-1430-2.md` (then `-3.md`, … for the first free path) in the project root and states that the earlier `novel-20260605-1430.md` must be kept, not deleted or overwritten.

## Project output locations

Sessions auto-start when Pi loads. Pi Chronicle resolves the output project from Pi's current working directory (`ctx.cwd`) and shows the active project key in the footer status (`● <key>`). Use `/chronicle:status` to confirm the resolved project and `Progress/` path before ending a session.

| Situation | Project key | Chronicle output (`/chronicle:end`) |
|---|---|---|
| cwd is under `4_Project/<key>/...` | detected `<key>` | `<vault>/4_Project/<key>/Progress/chronicle-YYYYMMDD-HHmm.md` |
| cwd is inside a vault (`.pi/` or `.obsidian/` ancestor) but not under `4_Project` | `scratch` | `<vault>/4_Project/scratch/Progress/chronicle-YYYYMMDD-HHmm.md` |
| cwd is outside any vault | `scratch` | `<cwd>/Progress/chronicle-YYYYMMDD-HHmm.md` |

Example: clone this repo and run `pi -e .` from the repository root (outside a vault layout). The footer shows `● scratch`, and `/chronicle:end` writes to `./Progress/chronicle-YYYYMMDD-HHmm.md` relative to that cwd.

Distill and novel follow-ups reuse the same resolved project:

- `/chronicle:distill` recommends `Progress/chronicle-distill-<format>-YYYYMMDD-HHmm.md` under the resolved project.
- `/chronicle:novel` recommends `novel-YYYYMMDD-HHmm.md` in the project root (the parent directory of `Progress/`).
