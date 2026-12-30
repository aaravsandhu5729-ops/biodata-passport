# Reproducing the demo

## Local test suite

With Node 22 or later, run `node --test` from the project root. No install is required. The suite uses synthetic CSV strings, the two checked-in example files and temporary output folders. CLI tests invoke the real command in a subprocess. They check the return codes, privacy canaries, strict review, existing output protection, changed source bytes and altered reports.

The linkage suite compares the union-find implementation with a separate exhaustive graph traversal on 100 small seeded sheets. It checks the connected record sets, each witness key and endpoint, as well as a 600-record chain. These are software checks. They cannot establish performance on real research data.

## Desktop and narrow-screen demo

1. Open `index.html` from the extracted folder with external connectivity disabled. Keep `src/` beside it. The example must show 22 records, seven blockers and three cross-split sets.
2. Tab to the first row of the split map and press Enter. Inspect the group link between records 2 and 9 and the specimen link between 9 and 16. The reported overlap is two of eight test records. Switch rows using Tab and Space.
3. Open **Mixed units in one assay**. The second spelling is isolated at logical record 15. Open **CSV guide** and close it with Escape.
4. Download the dataset card, report and manifest into a fresh folder. Keep the default filenames. Verify them with `node cli.js verify examples/study.csv --out PATH_TO_FOLDER`. Duplicate browser suffixes can prevent verification.
5. Select **Reviewed**. Expect 21 rows, no issues on the listed checks and no split-link buttons. This switches between two authored inputs. It does not repair your data.
6. Select **Open CSV** and choose the original fictional file. Then choose a deliberately truncated fictional CSV such as `a,b` followed by a line containing an unclosed double quote. A parse error must replace the prior results. No stale exports should remain.
7. Repeat at a narrow viewport. Check focus visibility, keyboard navigation, textual link explanations, split totals in the accessibility tree and readable status text without relying on color.

## Verification boundaries

Local release checks covered Node 22 and 24, plus an isolated offline Chromium headless shell at widths of 320, 390 and 1360 CSS pixels. The three downloads for the original example matched the CLI artifacts byte for byte. No network requests were needed. The repository includes a CI workflow for the Node checks. It has not run on GitHub. These checks do not certify screen-reader support, every browser or a physical phone. A browser that blocks local scripts or Web Crypto may require the CLI.
