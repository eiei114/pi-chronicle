# Changelog

## [Unreleased]

### CI

- Pin `actions/checkout` and `actions/setup-node` in `release-sync.yml` to the same full commit SHAs and Node version as `ci.yml`, and extend the release-sync workflow test to catch a drift back to floating refs or a diverging Node version.

## [0.3.26] - 2026-12-23

### Changed

- Bump the pi-sdk group to `@mariozechner/pi-coding-agent` 1.35.0 / `@mariozechner/pi-ai` 1.35.0 / `@mariozechner/pi-tui` 1.35.0 / `@sinclair/typebox` 0.34.49 (#105).
- Update the smoke test to install the latest `pi-coding-agent` with a matching `pi-ai` peer so `npm test` stays compatible with the bumped SDK.

## [0.3.25] - 2026-12-22

### Changed

- Dependabot: chore(deps-dev): bump the npm-dependencies group across 1 directory with 3 updates (#110).

## [0.3.24] - 2026-12-20

### Fixed

- Replace the chronicle file through a temporary sibling so a failed save cannot truncate it: `/chronicle:end` now renders the final markdown into a `chronicle-<start>.md.<pid>-<random>.tmp` file in the same `Progress/` folder and renames it over the destination, so a full disk, a killed Pi, or a filesystem error mid-write leaves the previous chronicle byte-for-byte intact instead of a half-written file at the path the session's marks and beats were recorded for. The temporary sibling is removed on every failure path, so a crash loop cannot leave `.tmp` files in `Progress/`. `/chronicle:export` keeps claiming its destination with an exclusive create: an existing file still returns the unchanged `FILE_EXISTS` refusal with nothing written and no temporary file created, and both commands' notifications are unchanged.

## [0.3.23] - 2026-12-17

### Fixed

- Normalise mark and beat labels at capture: newlines, tabs, and other control characters collapse to a single space and the result is trimmed before storing, so a multi-line or control-character label no longer breaks the chronicle markdown structure. An empty label after normalization is treated as a cancelled capture (nothing recorded, no footer update, no notification). Labels longer than 300 Unicode code points are cut to 300 code points on a code-point boundary with a trailing `…`. `docs/chronicle-format.md` documents the single-line rule and the bound.

## [0.3.22] - 2026-12-09

### Fixed

- Finish the shared session guards across the chronicle commands: `/chronicle:novel` with no active session now reports "No active session to turn into a novel." instead of the generic guard whose second sentence only fits commands that record entries, and `/chronicle:status` notifies its no-active-session guard at level `warning`, the severity `/chronicle:mark`, `/chronicle:beat`, `/chronicle:end`, `/chronicle:export`, `/chronicle:distill` and `/chronicle:novel` already used for the same condition. The `Session has no marks or beats yet.` detail line on `/chronicle:status` and every existing guard string are unchanged.

## [0.3.21] - 2026-12-09

### Fixed

- Record one capture instant per `/chronicle:mark` and `/chronicle:beat`: the confirmation now prints the time from the same clock read that is stored on the entry, so a capture landing on a minute boundary no longer confirms `@ 15:00` while the chronicle markdown and the distill/novel timeline record `14:59`. Labels, prompts, cancellation, footer counts, and message wording are unchanged.

## [0.3.20] - 2026-12-08

### Changed

- Pin the README install example to the published `0.3.19` release and extend the `docs/release.md` recovery log through `0.3.19`, so the `(latest)` marker, the release summary line and the README pin move together. `ROADMAP.md` release status now records the published `0.3.19` line instead of the stale `0.3.10` one. Documentation only: no command, behaviour or release-workflow change.

## [0.3.19] - 2026-12-07

### Changed

- Verify compatibility with Pi SDK 1.7.0, pin the development/test SDK dependencies, and refresh the actual-host smoke evidence.

## [0.3.18] - 2026-12-07

### Fixed

- Keep an existing distill or novel artifact instead of overwriting it: when the deterministic follow-up path (`Progress/chronicle-distill-<format>-YYYYMMDD-HHmm.md` or `novel-YYYYMMDD-HHmm.md`) already exists, the handoff prompt recommends the first free suffixed path (`-2.md`, then `-3.md`, …) and tells the agent to keep the earlier artifact at the base path untouched. The path choice only checks existence and writes nothing; with no existing artifact the unsuffixed path is recommended as before.

## [0.3.17] - 2026-12-05

### Fixed

- Preserve the chronicle markdown file when the `/chronicle:end` closing-note prompt is canceled: canceling now writes nothing, sends no notification, and leaves the session active, so an existing `/chronicle:export` snapshot at the same path survives a mistaken `/chronicle:end`. Submitting an empty note still finalizes and overwrites the file without a `## Closing` section.

## [0.3.16] - 2026-12-04

### Fixed

- Enforce the documented bound on the `/chronicle:distill` and `/chronicle:novel` follow-up prompts: the rendered timeline stops at a 3,000-character entry budget and adds one line naming how many later entries were omitted, so a long session no longer sends an unbounded follow-up message. `マーク数` and `ビート数` still report the session counts.
- Flatten each mark/beat label to one line before rendering it, so a multi-line label can no longer split the timeline or inject a `### 時系列` heading or a `~~~` fence into the prompt.

## [0.3.15] - 2026-12-03

### Changed

- Show the resolved `Progress/` destination on `/chronicle:status`, so the documented "confirm the path before ending a session" step works for detected projects and outside-vault folders.

## [0.3.14] - 2026-12-01

### Changed

- Verify compatibility with Pi SDK 1.6.0, pin the development/test SDK dependencies, and refresh the actual-host smoke evidence.

## [0.3.13] - 2026-11-30

### Fixed

- Explain how to preserve an existing export checkpoint and keep the session active instead of recommending finalization after a collision.

## [0.3.12] - 2026-11-21

### Changed

- Verify compatibility with Pi SDK 1.5.2, pin the development/test SDK dependencies, and refresh the actual-host smoke evidence.

## [0.3.11] - 2026-11-12

### Changed

- Sync release documentation to the published `0.3.10` line: pin the README install example to `0.3.10`, extend the recovery log, and derive the published version in `tests/docs-sync.test.mjs` from the release table instead of a hard-coded value.
- Add a docs-sync guard that keeps `ROADMAP.md` release status on the current package version.

## [0.3.10] - 2026-11-07

### Changed

- Verify compatibility with Pi SDK 1.5.0 and pin the development/test SDK dependencies.

## [0.3.9] - 2026-10-18

### Changed

- Cache the Japanese time formatter used for each distill and novel timeline entry.

## [0.3.8] - 2026-10-16

### Changed

- Verify compatibility with Pi SDK 1.2.0 and pin the development/test SDK dependencies.

## [0.3.7] - 2026-10-12

### Changed

- Verify compatibility with Pi SDK 1.1.0, pin the SDK dev/test dependencies, and run an actual-host behavior smoke in CI.

## [0.3.6] - 2026-09-30

### Changed

- Update `@earendil-works/pi-*` dependencies to `0.99.1`.

## [0.3.5] - 2026-09-27

- chore: periodic patch bump after 7+ days without npm publish

## 0.3.4 - 2026-09-27

- chore: periodic patch bump after 7+ days without npm publish

## 0.3.3 - 2026-09-27

- chore: periodic patch bump after 7+ days without npm publish

## 0.3.2 - 2026-09-27

- chore: periodic patch bump after 7+ days without npm publish

## 0.3.1 - 2026-09-27

- chore: periodic patch bump after 7+ days without npm publish

All notable changes to this project will be documented in this file.

This project follows semantic versioning.

## Unreleased

### Changed

- Clarify empty-session user messaging with actionable `/chronicle:mark` and `/chronicle:beat` hints, centralize no-active-session guards across mark/beat/end, and show empty vs entry-count footer status.
- Dogfood review for `/chronicle:export`: warn on empty sessions, clarify snapshot `ended:` semantics and export→end workflow in docs, and improve re-export guidance.
- Add dogfood fixture coverage, `writeChronicleSnapshot` unit tests, and `/chronicle:end` command tests.

## [0.3.0] - 2026-09-13

### Added

- Add `/chronicle:export` to write a mid-session chronicle snapshot without ending the active session.
- Add shared chronicle output helpers and document export vs end overwrite rules in `docs/chronicle-format.md`.
- Add export command tests for happy path, missing session, and overwrite refusal.

## [0.2.0] - 2026-08-25

### Added

- Turn `/chronicle:distill` into a follow-up Markdown artifact handoff with `flow`, `textbook`, `essay`, and `fiction` prompt contracts.
- Add focused command coverage for distill no-active-session, empty-session, cancel, and all format selection paths.

### Changed

- Share chronicle prompt rendering between `/chronicle:distill` and `/chronicle:novel` while preserving novel output naming and follow-up behavior.
- Bump package version metadata to `0.2.0` for the distill follow-up feature.

## [0.1.6] - 2026-08-22

### Changed

- Merge the 2026-08-22 managed OSS dependency and maintenance PR batch.
- Extract `renderChronicle` for unit coverage.
- Speed up CI dependency checks and consolidate Dependabot updates across ecosystems.
- Sync release recovery documentation with npm `latest` `0.1.5`.

## [0.1.5] - 2026-08-03

### Added

- Add dotfield.xyz Discord community badge to README.

### Changed

- Sync README pinned install example with `package.json` version.
- Expand project resolution and outside-vault fixture test coverage.
- Bump GitHub Actions `setup-node` to v7 and `@types/node` to 26.

## [0.1.4] - 2026-07-20

### Changed

- Bump `pi-coding-agent` and `pi-ai` peer dependencies to `^0.80.6`.
- Import `detectProject` from `lib/project.ts` in smoke tests.
- Document investigation of failed npm publish run 28700780370.

## [0.1.3] - 2026-07-04

### Fixed

- Resolve npm publish `E404` by removing `registry-url` from `setup-node` (DOT-493).
- Make auto-release `workflow_dispatch` the authoritative npm publish path (DOT-494).

### Added

- Add release sync guardrail script and registry drift recovery documentation (DOT-495).
- Add Buy Me a Coffee sponsor button and GitHub funding link.

## [0.1.2] - 2026-06-27

### Changed

- Align README install guidance with the current Pi OSS template (npm, GitHub, project-local, and `pi -e .` paths)
- Document `npm pack --dry-run` in Development and reflect actual shipped package contents
- Remove unused `skills/`, `prompts/`, and `themes/` entries from `package.json`

## [0.1.1] - 2026-06-05

### Changed

- Remove stale `/chronicle:start` references from command notifications and examples
- Align docs with auto-start session flow on Pi `session_start`

## [0.1.0] - 2026-06-05

### Added

- Auto-start session on Pi load via `session_start` event
- `/chronicle:mark` — add a timestamped mark label
- `/chronicle:beat` — add a typed beat (decision / blocker / milestone / try / revert)
- `/chronicle:end` — finalize session and write `chronicle-YYYYMMDD-HHmm.md` to vault `Progress/`
- `/chronicle:status` — show current session info
- `/chronicle:distill` — stub select for future v0.2.0 distill generation
- `/chronicle:novel` — generate a short novel from session records via Pi agent, write to project root
- Project auto-detection from `ctx.cwd` (walks up to find `4_Project/<project>/`)
- Fallback to manual project name input when outside vault
- Footer status indicator showing active project
