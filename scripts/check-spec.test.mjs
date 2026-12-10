import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkRepository,
  examplePolicyErrors,
  extractRequiredSections,
  missingSections,
  parseFrontmatter,
  repoRootFrom,
  validateFrontmatter,
} from "./check-spec.mjs";

const root = repoRootFrom(path.dirname(fileURLToPath(import.meta.url)));
const schema = JSON.parse(
  fs.readFileSync(
    path.join(root, "schema/clara-risk-md-v0.frontmatter.schema.json"),
    "utf8",
  ),
);

const valid = {
  schema_version: "clara-risk-md-v0",
  packet_id: "acme-2026-q3",
  company_legal_name: "Acme Systems Inc.",
  generated_at: "2026-09-02",
  risk_context_state: "COMPANY_REVIEWED",
  attestation_status: "COMPANY_ATTESTED_INTERNAL",
  review_provenance: "SELF_ATTESTED",
  reviewed_at: "2026-09-02",
  review_limitations: "No Clara or third-party review.",
  overall_confidence: "MEDIUM",
  evidence_index_location: "RISK_EVIDENCE_INDEX.md",
  question_sets: ["core", "cyber-liability", "market-a-2026"],
  known_unknowns_summary: "Supplier concentration requires review.",
  use_boundary: "Internal planning only; no professional advice.",
};

test("canonical frontmatter validates and allows an extra field", () => {
  assert.deepEqual(validateFrontmatter(valid, schema), []);
  assert.deepEqual(
    validateFrontmatter({ ...valid, extension_note: "namespaced later" }, schema),
    [],
  );
});

test("missing field, bad version, and impossible date fail", () => {
  const { packet_id, ...rest } = valid;
  assert.ok(
    validateFrontmatter(rest, schema).some((error) => error.includes("packet_id")),
  );
  assert.ok(
    validateFrontmatter({ ...valid, schema_version: "other" }, schema).some((error) =>
      error.includes("schema_version"),
    ),
  );
  assert.ok(
    validateFrontmatter({ ...valid, generated_at: "2026-02-31" }, schema).some((error) =>
      error.includes("generated_at"),
    ),
  );
});

test("frontmatter parser reads the published example shape", () => {
  const parsed = parseFrontmatter(
    [
      "---",
      "schema_version: clara-risk-md-v0",
      "question_sets: [core, cyber-liability]",
      'use_boundary: "Internal planning only; no professional advice."',
      "---",
      "body",
    ].join("\n"),
  );
  assert.equal(parsed.error, undefined);
  assert.deepEqual(parsed.data.question_sets, ["core", "cyber-liability"]);
  assert.equal(parsed.data.use_boundary, "Internal planning only; no professional advice.");
  assert.equal(parsed.body.trim(), "body");
});

test("example policy rejects a Clara-reviewed label and a private key", () => {
  assert.equal(examplePolicyErrors("review_provenance: SELF_ATTESTED\n", "x.md").length, 0);
  assert.ok(examplePolicyErrors("This file is Clara-reviewed.\n", "x.md").length > 0);
  assert.ok(
    examplePolicyErrors("-----BEGIN PRIVATE KEY-----\nabc\n", "x.md").length > 0,
  );
});

test("section headings are matched case-insensitively", () => {
  const spec = fs.readFileSync(path.join(root, "SPEC.md"), "utf8");
  const extracted = extractRequiredSections(spec);
  assert.equal(extracted.sections.length, 12);
  assert.deepEqual(missingSections("## Executive risk summary\n", [extracted.sections[0]]), []);
  assert.deepEqual(missingSections("no headings\n", extracted.sections).length, 12);
});

test("repository check passes on this tree", () => {
  assert.deepEqual(checkRepository(root), []);
});
