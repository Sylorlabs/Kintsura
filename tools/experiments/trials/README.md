# Luna author trial evidence

`index.json` covers 36 projects from A1 through L3. Each project has a `first` and a `revision` record. Read the corresponding prompt and revision in the file named by `protocol`, then compare the two stage directories. For example, `h1/first/review.json` records a center sample of 0.6969117241 against the 0.70 requirement. The revision has a different brief.

## Reading the results

| Check | First | Revision |
| --- | ---: | ---: |
| Submitted HTML matches its saved rebuild | 35 | 36 |
| Original browser run had no reported failures | 26 | 28 |
| Browser review after the A2 selector correction had no failures | 27 | 29 |
| Both native hosts matched their replay reference | 32 | 32 |
| Browser review clear and both native matches | 25 | 27 |
| First recorded compiler invocation returned zero | 33 | 35 |
| Compiler invocations | 616 | 406 |
| Nonzero compiler returns | 7 | 2 |

These counts describe recorded checks. A complete judgment also requires reading the source, checking the brief and reviewing the visuals. An empty failure list alone cannot establish fidelity. The archive preserves collected outcomes. The exporter does no fresh compilation, browser testing or native execution.

- **Browser.** Compare `<trial>-<stage>.log` with `<trial>/<stage>/review.json`. Reviews contain the grader's measurements and event order. The log and `original_failures` preserve the original verdict. A2 used `output#activations`. The original selector only recognized `output[data-value]`. Both A2 stages retain `review-selector.json` and the later `review.json`. Compare `grade.orig.mjs` and `grade.mjs`. A and B exercised four activations. Later graders exercised six.
- **Scope.** B1's gold check reads the recipe paint color, while its page draws a separate gold canvas. B2 and B3 failed desktop replay at both stages, leaving game replay unverified. A and B used the greenhouse scenario. C through L used the project model. The C2, C3 and F3 findings concern the material choices. Review `app/site.syl` together with each report's recipe values.
- **Native.** `native.log` records desktop and game runs, including the software run where present. A host's `matched` field requires the verifier's full-field and ordered-decision result. The exporter cross-checks tick continuity, the final tick and the count of step records against the CSVs in `native/proof/<host>/`. The replay scenarios do not exercise every part of each author's custom brief.
- **Compiler.** Each stage's `compiler.jsonl` is cumulative. The exporter verifies that the initial log is an exact prefix of the revision and that the revision equals the final trial log. `snapshot_first_line` is the first line for this stage. Error call numbers start at one within each stage. `logged_seconds` sums invocation durations. A build can invoke the compiler several times. The logs cannot establish total author time, assistance or the number of complete build attempts. Some projects include their own reports.
- **Sources.** Each stage includes the author's Sylor, CSS, manifests where supplied, scripts, assets, notes and text logs. The exporter verifies all 1,007 entries in the collectors' `sources.json` inventories, including omitted items. Eighteen stages lack a recorded `kintsura.json`. The bundle excludes vendor trees, generated native products, standalone HTML, author screenshots, videos and redundant traces. Compare `submitted_sha256` and `rebuilt_sha256` to the originals in `out/trials`. Collection and native logs use relative checkout paths. Their original hashes are in the index.
- **Images.** Review `start.webp`, `stroke.webp`, `settled.webp`, `phone.webp` and, from B onward, `pressure.webp`. The 350 grader previews include the original L3 revision start and five supplemental captures. The 138 in-viewport views in `phone-views/` come from submitted I through L pages at 390 × 844 in Chromium and WebKit. Each engine has two control views, a return view and `views.json`. The exporter checks frame order, vertical bounds and the recorded color-count threshold. The first 72 views (I/J) checked taps without saving each tap value. Of 66 K/L taps, 48 updated the count correctly. All 18 failures were on L1 and L3 where different buttons owned the count. See each K/L view’s actual and expected values. These previews use lossy WebP at quality 78 with width capped at 900 pixels. Consult the original PNGs for pixel checks and the original recordings for motion. `png_sha256` maps original filenames to their hashes.
- **Provenance.** The index records seven rounds with protocol, grader and collector hashes. C through L include frozen evaluator and collector hashes that the exporter checks. A and B lack those frozen hashes. The H/I protocol proposed I, and the I collection logs identify the later I/J package pin. Package digests come from the protocols. Package archives are outside this audit. Temporary trial paths in original scripts and prompts describe the historical setup.

## Cases with incomplete evidence

L1 placed two extra keys in the model. Both stages failed native import for Paper and Proof. The original L3 submission was source only. Its JSON package manifest failed at compile time. The index gives that stage status `build_failed`, missing numbers as null and no recorded images. A nonzero compiler return and the collector log are required for that exception. The revision corrected the manifest but kept the counter on North and South. Native import for Paper and Proof failed there too.

L3’s revision grader looked up the absent first review before it could exercise the page. Its status is `grader_interrupted`. The original error remains a failure. The supplemental run uses the byte-identical rebuilt page and omits the earlier color comparison. See `grade-kl-no-prior.mjs` and `l3/supplemental/review.json`. The author’s `enamel` function uses the same navy and orange in both sources. The revised pressure response passed, but activating Paper or Proof did not increment the readout. This supplemental result cannot improve the totals above. Review and collection logs use relative paths for the local checkout. The index gives hashes of the original files.

## Verify saved exports

The original A–L export contains `out/author-evidence/trials.zip` and a copy of `index.json`. The exporter is part of the [study archive](../README.md). The archive used fixed timestamps and stable entry order. The index records the WebP version. From an extracted archive, verify the files using its checksum list.

```sh
shasum -a 256 -c SHA256SUMS
```

The checksums cover the exported files. Verifying the original HTML, omitted files and PNG hashes requires the saved trial tree.

## Extended export for A through N

`out/author-evidence-mn/trials.zip` and `index.json` include six additional blind projects with two stages each. In schema 3, `summary.first`, `revision` and `total` cover all 42 projects. `summary.mn` isolates the additional stages. The eighth round uses `luna-tools-v8a.zip`. The exporter checks the grader, collector and phone script hashes against `protocol-mn.json`.

| Recorded check | A–N first | A–N revision | M/N first | M/N revision |
| --- | ---: | ---: | ---: | ---: |
| Stages | 42 | 42 | 6 | 6 |
| Same offline bytes | 41 | 42 | 6 | 6 |
| Original browser run clear | 32 | 34 | 6 | 6 |
| Browser clear after A2 correction | 33 | 35 | 6 | 6 |
| Both native hosts matched | 38 | 38 | 6 | 6 |
| Browser clear and both native matches | 31 | 33 | 6 | 6 |
| First invocation returned zero | 39 | 41 | 6 | 6 |
| Compiler invocations | 775 | 520 | 159 | 114 |
| Nonzero returns | 7 | 2 | 0 | 0 |

M and N used the project model. Their archive includes top-level source, notes, scripts, logs and assets. The exporter checks all inventoried files, including omitted build and replay directories. Each stage adds five grader previews and six phone views. At 390 × 844, Chromium and WebKit each recorded 36 in-viewport taps with the expected count. See `phone-views/<trial>/<stage>/<engine>/views.json` for color counts, bounds and actual values.

The separate `replay` records cover 12 scripted runs and 10,170 ticks, counted once per sequence across hosts. The six M runs each used 397 ticks. N used 1,088 ticks per first stage and 1,508 per revision. Compare `gestures/` with the sampled traces in `study-replays/<trial>-<stage>/report.json`. Each accompanying log records desktop and game passes and matches for Node, Chromium and WebKit. The exporter checks normalized gesture inputs, stage boundaries, WASM identity against the native build, identical desktop and game model CSVs, per-tick counts and control hashes, and action totals and values at gesture boundaries. Saved logs supply the Node and browser verdicts. Missing or inconsistent evidence stops the export. The index gives original report, log, input and native trace digests. The archive omits replay binaries, HTML, screenshots and full replay CSVs.

The archive stores each M/N asset once in `shared-assets/`. Each stage’s `source.shared_assets` maps its original app-relative filenames to those members. Compare their hashes with `sources.json`.

Phone and gesture checks are supplemental and leave the original grades intact. Visual quality, motion, physical pen feel and human perception require separate review. Scripted agreement only covers the gestures and hosts recorded here.

## Spring Melt and Polar

The A–P export is in `out/author-evidence-op`. The archive includes the earlier stages. The smaller exports keep their original cutoffs. O and P used the same `luna-tools-v9.zip` from `protocol-op.json`, plus the fields compiler. All twelve submissions reproduced their original offline files and matched both native views.

| Recorded check | A–P first | A–P revision | O/P first | O/P revision |
| --- | ---: | ---: | ---: | ---: |
| Stages | 48 | 48 | 6 | 6 |
| Same offline bytes | 47 | 48 | 6 | 6 |
| Original browser run clear | 36 | 38 | 4 | 4 |
| Browser clear after A2 correction | 37 | 39 | 4 | 4 |
| Both native hosts matched | 44 | 44 | 6 | 6 |
| Browser clear and both native matches | 35 | 37 | 4 | 4 |
| First invocation returned zero | 44 | 46 | 5 | 5 |
| Compiler invocations | 931 | 639 | 156 | 119 |
| Nonzero returns | 10 | 4 | 3 | 2 |

The O/P export checks 211 source hashes and 10,752 replay ticks. Each of the six Spring Melt submissions ran for 881 ticks. Each Polar submission ran for 911. The exporter validates all original recorded bytes before substituting a local path in the P1 log copies. The index identifies redacted logs. The original compiler diagnostics, including errors and first attempts, remain recorded in the source checkout.

Each emulated phone browser registered 36 taps. These taps did not test vertical brushing. A separate Chromium swipe check found that all three Polar revisions lost upward strokes to page scrolling. The check of rebuilt copies is a follow-up only. See [author results](../../../docs/AUTHOR_TRIALS.md) for motion, materials and the difference between a passing replay and a convincing application.

## Gilt and Punchcard

Use `--include-qr` to include A through R. The Q/R submissions are the frozen first and revised versions of six assignments with a separate compiler, SDK pin and gesture sequences. All 12 reproduced the submitted offline bytes. All 327 logged compiler calls succeeded. Both native hosts matched and all 72 phone taps landed. The exporter checks 676 source hashes and 10,800 replay ticks for this pair of tasks.

The browser grades passed 4 of 6 first versions and 5 of 6 revisions. Q3 first used a forbidden named finish. R3 failed the luminous pattern requirement both times. Its counter and field history agreed across hosts while the wrong color was visible. See [author trials](../../../docs/AUTHOR_TRIALS.md) for the separate visual review and the limits of those results.
