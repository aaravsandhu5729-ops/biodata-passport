# BioData Passport

An offline CSV audit for assay and expression **sample metadata** before machine learning. Inspect which records tie a holdout to training, find inconsistent units or identifiers, and produce a dataset card with reproducible evidence.

**Try it:** extract the project, open [index.html](index.html) in a recent browser and select a row in the split map. No account, server, installation or network connection is required. The two built-in examples are fictional. Use only synthetic, non-sensitive metadata.

![Offline split map showing three linked sets. Records 2 and 9 share a group ID. Records 9 and 16 share a specimen ID.](docs/demo.png)

## The mistake this catches

Imagine an analyst evaluating a model on metadata from two fictional readouts. The test split has unique sample IDs relative to training. But the same underlying material can appear under different sample IDs.

| Logical CSV record | Split | Shared evidence |
|---|---|---|
| 2 | train | Shares a group with record 9 |
| 9 | validation | Bridges group and specimen keys |
| 16 | test | Shares a specimen with record 9 |

Checking sample IDs alone finds **zero** cross-split sets. Connecting every supplied identity key finds **three** sets involving seven records. Two of eight test rows connect to training. The bridge is a reason to investigate possible leakage. Whether it invalidates a study depends on the intended generalization task.

Try **Reviewed** to see a separate, fictional, pre-training revision. It has 21 records and passes the implemented checks. [See exactly what changed](docs/method.md#example-revisions). No input is rewritten, silently converted or automatically repartitioned.

## Run from a terminal

Use Node.js 22 or later. All runtime and test code uses built-in APIs. There is no install step.

```sh
node cli.js verify examples/study.csv --out examples/report
node cli.js audit examples/reviewed.csv --out my-audit --strict
node --test
```

To see the blocked audit, run the next command separately. It **writes the reports and exits 1 by design**.

```sh
node cli.js audit examples/study.csv --out flagged-audit
```

Use a fresh output directory each time. The parent directory must exist. Verification recomputes the audit, then compares each of the three expected files byte for byte. An unchanged blocked audit verifies successfully. Extra files are outside the verification scope.

| Code | Meaning |
|---:|---|
| 0 | PASS, advisory REVIEW without `--strict`, or a successful verify |
| 1 | BLOCK, or REVIEW with `--strict` |
| 2 | Bad input, unsupported invocation, file error or existing output directory on audit |
| 3 | A verification artifact differs or is missing |

## CSV contract

One row represents one sample. Use one complete partitioned sample sheet, separate from a numeric feature matrix. Repeated measures need distinct sample IDs and an appropriate grouping key. Long tables with several measurements per sample require a deliberate reshape first.

```csv
sample_id,batch_id,assay,unit,split,group_id,specimen_id
F01,B1,Orchid glow,RFU,train,G1,S1
F02,B1,Orchid glow,RFU,validation,G1,S2
F03,B1,Orchid glow,RFU,test,G2,S2
```

| Column | Interpretation |
|---|---|
| `sample_id` | Required. One unique identifier per row. Exact copies and conflicting records are distinguished. |
| `batch_id` | Required. Batch membership does not link identities. An entirely split-specific batch pattern prompts review. |
| `assay` and `unit` | Required. Compare unit spellings within each assay. Review scales and transformation histories at source. |
| `split` | Required. Use `train`, `validation` or `test`. Accepted aliases are `training`, `val`, `valid` and `testing`. |
| `group_id`, `specimen_id`, `donor_id`, `patient_id`, `subject_id`, `participant_id` | Optional separate namespaces for fictional IDs. Supply the meaningful grouping key or keys. Absent linkage coverage triggers review. Never enter real patient identifiers. |

UTF-8 comma-separated text, including quoted commas, doubled quotes, embedded line breaks, CRLF and optional BOM. Header case, whitespace, hyphens and underscores are normalized. Identifier values preserve case and leading zeros. See [missing tokens, bounds and failure modes](docs/method.md).

## Outputs

- [Dataset card](examples/report/dataset-card.md) summarizes scope, coverage, warnings and a checklist for the researcher. Fill in provenance, permissions and intended use in a separate copy.
- [Report JSON](examples/report/report.json) carries every finding, record numbers, split membership, connecting evidence and unit groups. The header is record 1. Multiline quoted cells occupy one logical record.
- [Manifest](examples/report/manifest.json) binds the exact input bytes, rule and tool versions and SHA-256 hashes of both artifacts. [Manifest schema](docs/manifest.schema.json) · [Report contract](docs/method.md#output-contract)

A PASS covers supplied fields and known rules only. Missing group labels, mislabeled units, unobserved dependencies, target leakage, preprocessing before splitting and prior test exposure can still invalidate an evaluation.

## Privacy and use

The UI reads a selected file in memory. It has no network requests, remote assets, persistence, telemetry or model calls. Downloaded artifacts omit filenames and raw cell contents. They still expose counts, record positions, identity relationships and linkable file hashes. **Treat outputs as sensitive.** The app cannot protect against browser extensions, shared storage, backups or disclosure of the source. It provides neither anonymization nor permission to use data. Review [local handling and limitations](docs/method.md#privacy-boundary).

Keyboard users can tab through controls, select a set with Enter or Space, expand evidence and dismiss the CSV guide with Escape. Text equivalents accompany the map and status colors. [Verification and accessibility checks](docs/verification.md).

## Where AI fits

A split audit asks whether repeated keys connect records. Deterministic graph traversal gives inspectable answers without training or sending data to a model. The project makes no AI accuracy claims. Group-aware evaluation is discussed in [scikit-learn’s cross-validation guide](https://scikit-learn.org/stable/modules/cross_validation.html#cross-validation-iterators-for-grouped-data).

**Development attribution:** created with substantial AI assistance from OpenAI Codex for implementation, fictional fixtures, tests, documentation and UI review. The fixtures are designed examples. No real laboratory, patient or production model was evaluated.

## License and contributions

[MIT](LICENSE) covers the original project code, documentation and authored examples. No third-party datasets are included or relicensed. The package is marked private to prevent unintended npm publication. Contributions should use tiny invented examples and include regression tests. Never submit private sample sheets, real identifiers or actual audit artifacts.
