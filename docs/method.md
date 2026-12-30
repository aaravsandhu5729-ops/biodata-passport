# Method and limitations

## Example revisions

The [original](../examples/study.csv) and [reviewed](../examples/reviewed.csv) sheets are two intentionally authored versions of a fictional study. They represent a sample sheet before training, separate from the assay feature values. The names Orchid glow and Lagoon index and every identity key were invented.

- Original record 7 lacks its sample ID, and 12 lacks its batch. The fictional source supplies both in the revision.
- Record 15 uses a different unit convention for Orchid glow. The revision assumes a verified source correction. Real values or transformations would need independent review. Renaming a unit cannot convert a measurement.
- Records 20 and 23 are exact copies. The authored revision omits the duplicate at 23.
- The linked sets are 2–9–16, 4–18 and 11–17. The revision places each set together before any model fitting, moving 2 and 9 to test, 18 to training and 17 to validation. These particular assignments are illustrative. The tool never selects an allocation.

In a real ML workflow, determine the unit of independence with the study owner. If a held-out set has already influenced preprocessing or model selection, moving a few records cannot undo that exposure. Rebuild the evaluation plan and reserve untouched data.

## File and key semantics

- UTF-8, optional initial byte order mark, commas and double quotes. Use a consistent width, unique headers and no whitespace outside closing quotes. No comment lines, dialect detection, lossy encoding fallback or silent skipping of interior blank lines.
- Maximum 4 MiB, 20,000 data records, 64 columns, 300,000 cells including headers, 8,192 UTF-16 code units per cell and 10,000 findings. Larger inputs require a different implementation. Auditing fragments loses cross-file connections.
- Headers ignore case, whitespace, hyphens and underscores. A duplicate after normalization is a parse error. Unsupported headers are only counted. Some unfamiliar identity-like headers prompt review. There is no automatic mapping of ambiguous fields.
- Recognized values are trimmed and Unicode NFC-normalized. Unicode format controls and default-ignorable code points in headers and recognized fields are rejected to prevent invisible separators from silently splitting keys. Embedded spaces, case, leading zeros and visually similar letters can still distinguish IDs. Some case-only variants prompt review. Explicitly normalize source-specific conventions upstream.
- Empty strings, `NA`, `N/A`, `null`, `unknown`, `missing`, `none`, `NaN`, `not available`, `.` and `-` are reserved missing markers, case-insensitive except that the two-letter unit marker `NA` must be uppercase. This preserves `nA`. A legitimate ID that resembles a marker needs a different unambiguous source encoding.
- Split values are case-insensitive after trimming. Unknown split values block use. Their records still participate as links and can connect known partitions. Unit comparisons preserve case. The engine never calculates conversions or infers whether two spellings are scientifically equivalent.

## Split map

Each logical record is a vertex. For each identity field separately, connect nonempty equal values. Do not connect a batch or assay. An identically spelled group and specimen are different keys unless records provide a bridge.

The engine uses union by size and path compression. Within each equal-value bucket the first occurrence links subsequent records. Each successful merge contributes an edge with the field name and two record numbers. A mixed component of size k has k − 1 retained edges. These edges form one witness tree. Other redundant equalities are omitted. Every component spanning at least two recognized partitions is a blocker. The sample-only comparison repeats the process with `sample_id` alone. Other keys can reveal new components or merge existing ones, so the two counts need not be monotonic.

The map arranges each set by partition. A number is the first record in that partition, and +N indicates N more. The connecting bar represents membership, not a claim that the displayed records share a direct key. Select the set to inspect up to four direct links. The JSON report includes every retained edge. At most five sets appear per page.

A count of zero means no detected crossing in the comparable keys. Null means no comparable coverage. Coverage can be partial. A nonempty key on two splits never proves that all records can be linked. Review missing fields before interpreting low counts.

## Rules

| Decision | Finding codes | Meaning |
|---|---|---|
| BLOCK | REQUIRED_COLUMN, REQUIRED_VALUE, INVALID_SPLIT | Missing required columns, blank required values or invalid split |
| BLOCK | DUPLICATE_RECORD, SAMPLE_CONFLICT | Equal parsed rows across all columns or one normalized sample ID with different row data |
| BLOCK | UNIT_CONFLICT | Several observed unit spellings inside the same assay |
| BLOCK | SPLIT_LINK | A connected set spans recognized splits |
| REVIEW | SINGLE_SPLIT, TRAIN_ABSENT | No split comparison or no training partition |
| REVIEW | LINKAGE_UNAVAILABLE, LINKAGE_GAP, UNRECOGNIZED_KEY | Missing grouping columns, partially filled optional keys or a likely unrecognized grouping header |
| REVIEW | CASE_VARIANT, BATCH_NESTING | Possible inconsistent casing, or multiple known batches each contained within a single recognized split |

BLOCK takes priority over REVIEW. PASS means that no implemented check raised a finding. Rule counts are findings, not disjoint records. For example, a sample conflict may also create a split link. A deliberately batch-held-out evaluation can legitimately trigger REVIEW.

## Output contract

- `report.json` includes `schema`, `version`, `ruleset`, `input`, `status`, `summary`, `columns`, `linkage` and `findings`. `columns.presentValues` uses null for absent columns and counts known values otherwise. Zero is a measured count. An omitted grouping column is outside the graph.
- Each finding has a stable `code`, severity `level`, optional known `field`, generic `title`, action and logical `records`. Unit groups list record numbers by observed spelling without exposing the strings. A split finding points to a one-based `component` index in `linkage.components`.
- The dataset card is a review template with up to 30 findings and 12 record numbers per finding. Complete its research questions in a separate copy so verification can still reproduce the emitted bundle.
- [The manifest](manifest.schema.json) is unsigned. It fingerprints exact CSV bytes, including line endings and any BOM, and separately fingerprints the UTF-8 Markdown and JSON outputs. It contains no time, source path or ID hashes. Same input and tool versions should reproduce the same bytes. Neither a hash nor a successful verify proves origin or authorization. Preserve the bundle and tool version together.

## Privacy boundary

Only use invented, non-sensitive metadata. The user interface loads static assets from the local project and reads the selected file through the browser File API. It has no server, persistence API, telemetry, external model, remote font or network dependency. The CLI reads a bounded regular file. It refuses direct input symlinks and existing output directories. Keep inputs and outputs in trusted folders. The tool does not secure its host or defend against local file races.

No raw cell text, custom headers, source filenames or paths are deliberately copied to outputs, even for a parse error. Counts, record numbers, links and whole-file fingerprints can still reveal information or support reidentification with other knowledge. The source remains in process memory while being used. Browser downloads, terminal history, extensions, backups and the operating system are outside this tool’s control. Never commit actual study data. Ignore patterns are a convenience, not access controls.

## Known failure examples

- Two independent sites could both use `G1`. Combining them as one namespace creates a false link. A renamed specimen or an unrecognized linkage column can hide a real one.
- One assay consistently mislabeled as RFU passes the unit check. The tool compares labels, never underlying values. Distinct assay aliases can hide mismatches.
- A randomized split with preprocessing fitted on the full cohort can pass. Feature data, timestamps, model fitting, leakage through labels and outcome distributions are outside scope.
- Clean counts can coexist with low power, a biased cohort or inadequate governance. This tool provides no fitness, consent or clinical determination.
