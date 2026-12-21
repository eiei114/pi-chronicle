import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/release-sync.yml", "utf8");
const ciWorkflow = readFileSync(".github/workflows/ci.yml", "utf8");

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

  it("pins every action to a full commit SHA with a version comment", () => {
    const usesLines = [...workflow.matchAll(/^\s*-\s*uses:\s*(\S+)(.*)$/gm)];
    assert.ok(usesLines.length > 0, "release-sync.yml must use at least one action");
    for (const [, ref, rest] of usesLines) {
      const [, sha] = ref.match(/^[^@\s]+@([0-9a-f]{40})$/) ?? [];
      assert.ok(sha, `action ref must be pinned to a 40-char SHA: ${ref}`);
      const versionComment = rest.match(/#\s*(\S+)/)?.[1];
      assert.match(versionComment ?? "", /^v\d+\.\d+\.\d+$/, `version comment must be vX.Y.Z for ${ref}`);
    }
  });

  it("uses the same Node version as ci.yml", () => {
    const releaseSyncNode = workflow.match(/^\s*node-version:\s*(\S+)\s*$/m)?.[1];
    const ciNode = ciWorkflow.match(/^\s*node-version:\s*(\S+)\s*$/m)?.[1];
    assert.ok(releaseSyncNode, "release-sync.yml must set node-version");
    assert.ok(ciNode, "ci.yml must set node-version");
    assert.equal(releaseSyncNode, ciNode);
  });
});
