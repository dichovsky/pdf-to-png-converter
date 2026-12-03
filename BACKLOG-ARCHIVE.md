# Backlog Archive

> **Agent Rules:** Append completed tasks here. Add Impl: (Implementation details) and Rat: (Rationale/Why).

## ⚙️ ARCH / Core

- [x] 🟡 🐛 ARCH-001 Core: fix abs outputFolder resolution
    - **Impl:** swap `join(cwd, p)` → `resolve(p)` in pdfToPng.ts L142; update savePNGfile JSDoc
    - **Rat:** join silently rewrites abs paths under cwd, breaking documented relative/abs contract
- [x] 🟡 ♻️ ARCH-002 Core: single option normalization + validation layer
    - **Impl:** new `src/normalizePdfToPngOptions.ts`; reject empty outputFolder, bad verbosityLevel, ≤0 pages
    - **Rat:** consolidate split validation across cli.ts + pdfToPng.ts; create stable test seam
- [x] 🟡 ♻️ ARCH-003 Core: split pdfToPng.ts into composable modules
    - **Impl:** extract pdfInput, pdfjsLoader, pageRenderer, outputWriter, pageOrchestrator; pdfToPng.ts <80 LOC
    - **Rat:** ~490 LOC blob owned 8 responsibilities, blocked isolated unit testing
- [x] 🟡 🐛 ARCH-004 Core: harden writes vs symlink/TOCTOU
    - **Impl:** replace `fsPromises.writeFile` with `open(path, 'wx')` + fd.writeFile in savePNGfile
    - **Rat:** writeFile follows symlinks at target, defeating containment; `wx` fails EEXIST on POSIX
- [x] 🟡 ♻️ ARCH-005 Core: remove hidden mutation from page pipeline
    - **Impl:** savePNGfile returns `Promise<string>`; processAndSavePage builds new object via spread
    - **Rat:** mutating `pageOutput.path` and `.content` hid lifecycle, complicated debugging
- [x] 🟡 🐛 ARCH-006 Core: explicit pdfjs lifecycle with destroy()
    - **Impl:** swap cleanup() → destroy() in finally; wrap loading task .promise to destroy on reject
    - **Rat:** cleanup() only clears render cache; destroy() also terminates worker transport, frees memory
- [x] 🟡 ♻️ ARCH-007 Core: CLI as thin adapter over reusable execution API
    - **Impl:** extract buildPdfToPngOptions + executeConversion; run() <35 LOC, no process.exit mocks
    - **Rat:** 134-LOC run() mixed parsing, validation, logging, exit — untestable in isolation
- [x] 🟡 🧪 ARCH-008 Core: confirm + document CJS-only packaging
    - **Impl:** new `__tests__/exports.contract.test.ts`; add `_packageFormatNote` to package.json
    - **Rat:** mixed CJS + nodenext + .js specifiers is correct but lacked contract test against regression
- [x] 🟡 ♻️ ARCH-011 Core: route CLI through NormalizedPdfToPngOptions
    - **Impl:** extract `pdfToPngCore(pdfFile, NormalizedPdfToPngOptions)` in `src/pdfToPngCore.ts`; public `pdfToPng()` becomes a thin `normalize → core` wrapper; `buildPdfToPngOptions` returns `{ pdfFilePath, options: NormalizedPdfToPngOptions }` (no more manual field-by-field rebuild); `executeConversion` calls `pdfToPngCore` directly; new regression-guard test asserts `normalizePdfToPngOptions` is invoked exactly once per CLI run
    - **Rat:** before this change, the CLI normalized once and then handed a flat `PdfToPngOptions` object to `pdfToPng()` which normalized AGAIN — wasteful and worse, the manual field-by-field rebuild created a divergence risk where any new normalizer field had to be mirrored in two places or silently dropped before re-validation
- [x] 🟢 ♻️ ARCH-013 Core: collapse propsToPdfDocInitParams defaulting into normalizer
    - **Impl:** `propsToPdfDocInitParams(opts: NormalizedPdfToPngOptions)` and `getPdfDocument(buffer, opts: NormalizedPdfToPngOptions)` — non-optional normalized params; all `?? PDF_TO_PNG_OPTIONS_DEFAULTS.X` and `?? VerbosityLevel.ERRORS` mappers removed; pure field-rename body; `props.to.pdf.doc.init.params.test.ts` now normalizes raw props first before asserting
    - **Rat:** defaults lived in two places (the normalizer AND the pdfjs params mapper); structurally making `NormalizedPdfToPngOptions` the single validation boundary required removing every downstream fallback so divergence is impossible
- [x] 🟢 ♻️ ARCH-015 Core: remove speculative isNodeCanvasFactory guard in pageRenderer
    - **Impl:** deleted `src/node.canvas.factory.ts` + its test; `renderPdfPage` now uses `pdf.canvasFactory` directly (typed via a local `CanvasFactory` interface since pdf.js types the getter as `Object`); `@napi-rs/canvas` kept as a direct dependency (still type-imported in `CanvasAndContext` and required at runtime by pdf.js's Node renderer)
    - **Rat:** the `isNodeCanvasFactory()` duck-type guard always matched pdf.js's own built-in `NodeCanvasFactory` (it has a `create` method), so the project's class and its `new NodeCanvasFactory()` fallback were unreachable on the render path — runtime-verified. Deleting the dead seam removes a misleading abstraction and a contract-violating doc claim; rendered PNG output is unchanged (visual suites pass)
- [x] 🟢 ♻️ ARCH-014 Core: close `Uint8Array | ArrayBufferLike` union at getPdfFileBuffer
    - **Impl:** `getPdfFileBuffer` returns `Promise<Uint8Array>`; the ArrayBuffer branches wrap their fresh allocation in a view, and the out-of-contract fallthrough now throws `Unsupported buffer type: <shape>` instead of returning the value. `getPdfDocument(pdfFileBuffer: Uint8Array, …)` and the worker-mode copy in `pdfToPngCore` both drop their `instanceof Uint8Array ? … : new Uint8Array(…)` coercion. New `__tests__/input.shape.contract.test.ts` asserts every supported shape leaves the seam as a `Uint8Array`
    - **Rat:** the union forced two downstream modules to re-derive "what shape do we hand pdfjs", so the answer lived in three places. Closing it at the source makes `pdfInput.ts` the sole owner. Closing the RETURN type deliberately did not narrow what is ACCEPTED: `instanceof` is realm-bound and pdfjs itself took any `ArrayBuffer.isView` or numeric-`length` value, so cross-realm typed arrays/ArrayBuffers, `Uint8ClampedArray`, and byte array-likes (a JSON-round-tripped `Buffer`) are explicitly normalized rather than rejected — a review caught that the first attempt regressed all four. Only genuine non-byte-containers now throw
- [x] 🟡 ♻️ ARCH-012 Core: colocate output-folder prepare with savePNGfile
    - **Impl:** new `prepareOutputFolder(outputFolder): Promise<OutputFolderHandle>` in `src/outputWriter.ts` owns `resolve` + `mkdir` + the baseline `realpath`; `savePNGfile(name, content, folder: OutputFolderHandle)` and `new FilesystemSink(handle)` take the handle instead of two positional strings; `pdfToPngCore` no longer imports `node:fs` or `path.resolve` at all. Call order is preserved — the duplicate-name check still runs before the first output I/O, now expressed by gating on the raw `outputFolder` rather than on the resolved path. New `__tests__/output.folder.handle.test.ts` covers recursive creation, the symlinked-ancestor baseline, and a tampered-baseline write rejection
    - **Rat:** the SEC-001/002/003 threat model was split across two modules — `pdfToPngCore` created the folder and captured the realpath baseline, while `outputWriter` consumed it — and the baseline travelled as two loose strings a caller had to keep in sync. One module now owns folder lifetime, and the handle makes the pairing unforgeable
- [x] 🟢 ♻️ ARCH-016 Core: de-duplicate flat-filename rule (with ARCH-012)
    - **Impl:** new `src/flatFilename.ts` exporting `containsPathSeparator()` + `SEPARATOR_DESCRIPTION`; `pageOrchestrator.assertFlatFilename` and `savePNGfile` both call it and each keeps its own (different, tested) error message
    - **Rat:** the `sep === '\\' ? /[\\/]/ : /\//` predicate — load-bearing for SEC-001, since rejecting separators is what closes the TOCTOU window on intermediate directory components — was duplicated verbatim in two modules, so a future fix could land in one and silently miss the other
- [x] 🟡 ♻️ ARCH-009 Core: per-page PageMode replaces 4-flag boolean web
    - **Impl:** new `src/pageMode.ts` — discriminated union `PageMode = metadata | content | file` (mirrors `PngPageOutput['kind']`) + pure `optionsToPageMode(opts, sink)`; `processAndSavePage` takes one `PageMode` (8 args → 5) and switches on `kind`; the `resolvedPath === ''` sentinel is deleted; new `__tests__/pageMode.test.ts` table test over all 5 option combos
    - **Rat:** the mode was implicit in a web of 4 co-dependent booleans (`shouldReturnContent`/`returnMetadataOnly`/`outputSink` presence/`returnPageContent`) threaded through the orchestrator and disambiguated by a `path === ''` sentinel; making it one explicit, pure, table-testable mapping removes the sentinel and the option puzzle
- [x] 🟡 ♻️ ARCH-010 Core: evolve OutputSink to drop sentinel + NullSink (with ARCH-009)
    - **Impl:** deleted `src/nullSink.ts`; the in-memory case is now `PageMode.kind === 'content'` with no sink at all, so a sink exists only in `file` mode and always writes — `OutputSink.write` stays `Promise<string>` (no interface change), `FilesystemSink` kept as the sole adapter
    - **Rat:** `NullSink` existed only to return the `''` sentinel for the no-write path; once the mode is explicit (ARCH-009) that path carries no sink, so the stub adapter is dead. Deliberately did NOT adopt the backlog's literal `write() → Promise<string | undefined>` — that would re-introduce a sentinel-shaped "nothing written" signal and undercut ARCH-009; `Promise<string>` honors the intent (1 real adapter, sentinel gone)
- [x] 🟢 🐛 ARCH-021 Core: anchor relative PDF inputs and handle filesystem path limits
    - **Impl:** Open relative inputs synchronously against the OS working directory, then read and close the descriptor asynchronously. Preserve native output path errors and add guidance for a filesystem length rejection.
    - **Rat:** A working-directory change could select a different PDF. The destination filesystem determines its filename and full-path limits.

## 🧱 TYPE / Public API

- [x] 🟡 ♻️ TYPE-001 API: discriminated PngPageOutput union (major bump)
    - **Impl:** split into Metadata/InMemory/File variants with `kind` tag; update CHANGELOG + README
    - **Rat:** single shape hid 3 modes behind `content?` + sentinel `path: ''`; invariants in docs not types
- [x] 🟡 ♻️ TYPE-002 API: eliminate unsafe assertions + non-null casts
    - **Impl:** drop redundant `as Buffer`; add isNodeCanvasFactory guard; throw on null canvas / non-Buffer
    - **Rat:** four casts bypassed types at process/fs/library boundaries — exactly where surprises happen
- [x] 🟡 ♻️ TYPE-003 API: strengthen verbosityLevel + rotation types
    - **Impl:** verbosityLevel uses VerbosityLevel enum; rotation literal `0|90|180|270`; normalizeRotation helper
    - **Rat:** `number` widened public types; IDE gave no guidance, invalid values flowed to pdfjs

## ⚡ PERF

- [x] 🟡 ♻️ PERF-001a Perf: OutputSink abstraction
    - **Impl:** new OutputSink interface; FilesystemSink + NullSink; processAndSavePage uses injected sink
    - **Rat:** rendering was tightly coupled to in-memory Buffer; prerequisite for any sink/scheduling improvement
- [x] 🟡 ♻️ PERF-001b Perf: sliding-window page scheduler
    - **Impl:** replace Promise.all chunking with index-counter sliding window; preserve doc order
    - **Rat:** lock-step batches left concurrency slots idle when one page finished early; throughput loss

## 🖥️ CLI / DX

- [x] 🟡 🐛 CLI-001 CLI: stop swallowing getVersion() failures
    - **Impl:** throw on missing/malformed package.json; run() try/catch → console.error + exit(1)
    - **Rat:** returning 'Unknown' masked packaging defects; missing version is a bug, not a runtime state
- [x] 🟡 📦 DX-001 DX: stricter type-check job for release
    - **Impl:** new tsconfig.strict.json (skipLibCheck:false); npm run build:strict; CI step continue-on-error
    - **Rat:** main tsconfig hides type gaps in pdfjs-dist + @napi-rs/canvas — the most critical integrations
- [x] 🟢 🐛 CLI-002 CLI: truncate the argument list in the multiple-path usage error
    - **Impl:** `describePositionals()` in `src/cli.ts` names at most `MAX_LISTED_POSITIONALS` (5) arguments, then appends `and N more`; the total count stays in the message
    - **Rat:** a shell glob such as `*.pdf` can expand to thousands of paths and flood the terminal with the usage error

## 🛡️ SEC / QA

- [x] 🟡 🧪 TEST-001 QA: expand contract + security tests
    - **Impl:** 10-row table in `__tests__/security.path.test.ts` covers escapes, abs names, empty mask, bad pages
    - **Rat:** suite was strong on render integration but lacked boundary contract tests where regressions happen
- [x] 🟡 🐛 SEC-001 Sec: reject path separators in resolved page names
    - **Impl:** guard `[\\/]` in resolvePageName + savePNGfile (defense in depth); update JSDoc
    - **Rat:** intermediate-dir symlink swap could win TOCTOU race vs realpath/open; flat-name rule closes class
- [x] 🟡 🐛 SEC-002 Sec: cap input PDF size to prevent OOM
    - **Impl:** MAX_INPUT_BYTES=256MiB; stat() + isFile() pre-check on path branch; byteLength check on buffer branch
    - **Rat:** unbounded readFile of `/dev/zero` or fifo OOM-kills Node; clean DoS in service contexts
- [x] 🟡 🐛 SEC-003 Sec: cap concurrencyLimit upper bound
    - **Impl:** MAX_CONCURRENCY_LIMIT=16 enforced in normalizePdfToPngOptions when processPagesInParallel
    - **Rat:** N workers × 400MB canvas cap = attacker-driven memory blowup; default 4 unaffected
- [x] 🔴 🐛 VAL-001 Core: output filename collisions abort conversion with cryptic EEXIST + partial writes
    - **Impl:** resolve all page names up front in pdfToPngCore; findDuplicateOutputName pre-flight check throws a clear plain Error (flat filename + conflicting pages, no absolute path) before any output I/O when outputFolder is set; resolved names threaded by index into sequential + sliding-window loops
    - **Rat:** non-injective outputFileMaskFunc / duplicate pagesToProcess hit exclusive-create 'wx' mid-run → raw EEXIST, nondeterministic in parallel, leaked absolute path, and left the first colliding file on disk; pre-flight check makes it fail-fast and atomic. Gated on disk-writes only — in-memory/metadata conversions may legitimately repeat names
- [x] 🟢 🐛 SEC-005 Sec: brand-check byte-container input through the `ArrayBuffer.prototype.byteLength` getter
    - **Impl:** `genuineBufferByteLength()` in `src/pdfInput.ts` reads the size through the cached `ArrayBuffer` and `SharedArrayBuffer` prototype getters, which throw for any other receiver; the cross-realm branch copies only when the getter succeeds, applies `maxInputBytes` to that real size, and lets an object that only forges the tag fall through to `Unsupported buffer type`
    - **Rat:** `{ length: n, [Symbol.toStringTag]: 'ArrayBuffer' }` passed the tag check and reached an O(n) copy past the `maxInputBytes` cap (2^26 elements got past a 1 KiB cap); JSON cannot set symbol keys, so only in-process objects could trigger it, but the cross-realm `SharedArrayBuffer` tag added next to the `ArrayBuffer` tag widened it. A Proxy around a real Array that lies about its `length` is not covered; it is equally in-process only and costs no more than passing a large real Array

- TOOL-001 — Unified builds, type checks, and maintenance scripts on TypeScript 7.
