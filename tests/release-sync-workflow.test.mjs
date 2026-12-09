import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/release-sync.yml", "utf8");

describe("release-sync workflow", () => {
  it("runs on a schedule and on manual dispatch", () => {
    assert.match(workflow, /^\s*schedule:/m);
    assert.match(workflow, /^\s*workflow_dispatch:/m);
  });

  it("runs the release sync check", () => {
    assert.match(workflow, /run:\s*npm run release:sync-check\s*$/m);
  });

  it("is read-only", () => {
    assert.match(workflow, /^permissions:\s*\n\s+contents:\s*read\s*$/m);
    assert.doesNotMatch(workflow, /contents:\s*write/);
    assert.doesNotMatch(workflow, /secrets\./);
  });
});
