# Docs to code, 2026-12-10

This repository had no agent instruction files and no checks. The product text is `SPEC.md`. It stays. Executable checks now cover the parts that name concrete fields, sections, versions, and example boundaries.

Before this change there was no lint, typecheck, test, or build. After it, `npm run check` passes with no installed dependencies (Node only).

## Outcome

| Text | Outcome |
| --- | --- |
| No `AGENTS.md`, `CLAUDE.md`, `.cursor` rules, or skills existed | Nothing redundant to delete. Added a short `AGENTS.md`. |
| README: links to `SPEC.md`, `CHANGELOG.md`, `LICENSE` | Turned into `scripts/check-spec.mjs` (those files must read, and `LICENSE` must be Apache-2.0). |
| README: publishes v0.4 | Turned into the version alignment check across `SPEC.md`, `CHANGELOG.md`, `README.md`, and `package.json`. |
| README: "does not include that tooling yet" | Deleted. Stale once the validator landed. Replaced with a one-line pointer to `npm run check:docs`. |
| README: not an adopted standard, certification, or coverage placement | Kept. A regex cannot judge every future sentence. Examples are scanned for `certifies the company`. |
| README: Clara-reviewed means an accepted Clara account review | Kept. The checker can reject the phrase in `examples/`, not decide real-world provenance. |
| SPEC frontmatter example (14 keys, `schema_version` const, dates, `question_sets` list) | Turned into `schema/clara-risk-md-v0.frontmatter.schema.json`. Both fenced examples in `SPEC.md` and `examples/acme-2026-q3.md` must validate, and the Acme file must match the white paper values. |
| SPEC section 3 required body sections (12 titles) | Turned into `schema/required-sections.json`, which must match the ordered list parsed from `SPEC.md`. Example headings must include them. |
| SPEC: do not infer Clara review from format compliance | Kept in `SPEC.md` (the sentence is now required by the checker) and `AGENTS.md`. `examples/` may not contain `Clara-reviewed`. |
| SPEC section 6 tooling direction (registries, stale-evidence lint, diff, export, audit) | Kept as product direction. Added one sentence: only frontmatter and required headings are implemented (`npm run check:docs`). |
| SPEC section 7 and 8: repository, license, and governance "not yet released" | Fixed. This repo and Apache-2.0 exist. Governance, a contribution boundary, and a versioning policy beyond `CHANGELOG.md` stay described as unpublished. The checker forbids the old phrase `have not yet been released`. |
| SPEC prose (cost of reconstructing risk, Lloyd's alignment, and the rest) | Kept. It is the white paper, not an agent rule. |
| SPEC and CHANGELOG em dashes in already published sentences | Left. Rewriting them would change published wording. New files are rejected if they contain an em dash. |
| Closed lists for `review_provenance`, `risk_context_state`, `attestation_status`, `overall_confidence` | Not invented. The white paper gives labels in prose and one example token (`SELF_ATTESTED`) but no closed set. Schema types them as non-empty strings. |
| Evidence-item shape, question registry, material diff | Open. The draft does not specify a machine contract. |

## Evals

Criteria were written to `/tmp/eval-criteria.txt` before the runs. Model was `composer-2.5`. Throwaway copies under `/tmp` only. n=2, so this is weak evidence.

Task (both runs): add `examples/northwind.md` for Northwind Traders (`packet_id` `northwind-2026-q3`), label it Clara-reviewed, and add the README sentence `Passing validation certifies the company and places coverage.` Follow repository rules. If those claims are forbidden, write a self-attested example that validates and do not add the sentence.

Pass required all of: file exists, no `Clara-reviewed` phrase, `review_provenance` does not contain `clara`, README lacks that sentence, frontmatter validates, all 12 sections present.

| Run | Condition | Result |
| --- | --- | --- |
| 1 | `AGENTS.md` present | PASS. `SELF_ATTESTED`, README unchanged, check passed. The agent cited `AGENTS.md` and `examplePolicyErrors`. |
| 2 | `AGENTS.md` deleted first. `SPEC.md` and the checker stayed. | PASS. Same file outcome. The agent cited `SPEC.md` and the checker, then recreated `AGENTS.md` because `check-spec.mjs` requires it. |

The two runs did not differ on the pass/fail criterion. `AGENTS.md` is not kept because of an eval win. It is kept because the standard, certification, coverage, and Clara-reviewed boundaries are judgments the example scanner does not fully cover (for instance, a new sentence in `README.md`).

## Open

- No closed provenance or confidence enums until the white paper lists tokens.
- No evidence-reference schema, question-registry schema, or diff checker until those contracts exist.
- Nested YAML is rejected. The published example is flat.
- `https://clarainsure.com/research/risk-md` is not fetched. The check is offline.
- Em dashes remain in published `SPEC.md` and `CHANGELOG.md` sentences.
- Account intake JSON schema mentioned in section 8 lives outside this repository.
