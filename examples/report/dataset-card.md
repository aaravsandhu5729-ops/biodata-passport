# Dataset card · sample metadata

**BLOCK** · BioData Passport 1.0.0 · sample-sheet/1.0

This card describes one CSV snapshot. A pass covers only the supplied columns and implemented checks.
No measurements, reference labels or model behavior were evaluated.

## Snapshot

| Metric | Count |
|---|---:|
| Records | 22 |
| Distinct nonempty sample IDs | 20 |
| Known batches | 3 |
| Known assays | 2 |
| Split · train | 7 |
| Split · validation | 7 |
| Split · test | 8 |
| Split · unknown | 0 |

## Split audit

- Linkage keys supplied · sample_id, group_id, specimen_id
- Mixed components using sample IDs alone · 0
- Mixed components using all available keys · 3
- Records in those components · 7
- Test records linked directly or indirectly to training · 2

A missing key cannot establish independence. Shared keys indicate possible overlap and need context.
Batches are technical metadata and do not connect records.

## Field coverage

| Field | Nonempty records |
|---|---:|
| sample_id | 21 |
| batch_id | 21 |
| assay | 22 |
| unit | 22 |
| split | 22 |
| group_id | 22 |
| specimen_id | 22 |
| patient_id | not supplied |
| donor_id | not supplied |
| subject_id | not supplied |
| participant_id | not supplied |

Other columns ignored for linkage and validation · 0

## Findings

Blockers · 7  
Review items · 0

- **REQUIRED_VALUE** · Missing sample_id (records 7). Recover the value from the source. Leave unresolved records out of training.
- **REQUIRED_VALUE** · Missing batch_id (records 12). Recover the value from the source. Leave unresolved records out of training.
- **DUPLICATE_RECORD** · Repeated record (records 20, 23). Confirm the source export. Avoid weighting a repeated observation twice.
- **UNIT_CONFLICT** · Mixed units in one assay (records 2, 5, 6, 8, 9, 10, 13, 15, 16, 19, 20, 21 …). Check the source scale and transformation history before comparing values. No conversion was applied.
- **SPLIT_LINK** · Linked records span splits (records 2, 9, 16). Review the source links. Allocate connected records together before fitting and reserve a fresh holdout if exposed.
- **SPLIT_LINK** · Linked records span splits (records 4, 18). Review the source links. Allocate connected records together before fitting and reserve a fresh holdout if exposed.
- **SPLIT_LINK** · Linked records span splits (records 11, 17). Review the source links. Allocate connected records together before fitting and reserve a fresh holdout if exposed.

The first 30 findings are shown with up to 12 record numbers each. See report.json for the full evidence.
Numbers refer to logical CSV records, counting the header as 1.

## Researcher notes to complete in a separate copy

- [ ] Dataset origin, collection window, stewardship and permission to use
- [ ] Intended prediction task, population, exclusions and limitations
- [ ] Assay definitions, unit conventions, missingness and transformations
- [ ] Independent sampling unit, partition strategy, label provenance and prior exposure
- [ ] Known sources of bias, permitted sharing, retention and reviewer sign-off

## Reproduction

Input SHA-256 · bd1bbee2d9c70a5baa1128f45da396ab20655d69f83650eccb02f14383744f39

Record numbers, relationship graphs and hashes can link a report to a source. Review disclosure before sharing.
