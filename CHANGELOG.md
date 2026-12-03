# Changelog

This file records all notable changes to this project.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

## [5.0.0] — 2026-12-03

### Changed

- **Breaking (major):** Raised the minimum Node.js runtime version from `>=22.13.0` to `>=24`. Node.js 22 and 23 are no longer supported. The public API, exports, options, defaults, and output shapes are the same as in 4.3.0. Migrated the contributor toolchain (`.nvmrc`, `Dockerfile`, and Windows CI) to Node.js 26, and updated the Ubuntu CI test matrix to Node.js 24 and 26.
- Updated `pdfjs-dist` from `~6.4.299` to `~6.5.438` and `@napi-rs/canvas` from `~1.0.13` to `~1.2.1`. The golden images stay the same. Added the two QuickJS license files from `pdfjs-dist` 6.5.438 to the WebAssembly asset check.
- Moved all maintained code to TypeScript 7. Node runs maintenance scripts directly. Oxlint checks types and Oxfmt formats source and documentation (they replace ESLint and Prettier). Updated Vitest and its coverage provider to 5.1.2. Pinned npm 12.2.3 in the publish workflow.
- Migrated the visual tests to `png-visual-compare` 8.0.0. Pixelmatch 8 uses a new color-distance metric. A per-pixel threshold of `0.074` detects visible shifts from gray to teal. The golden images and the six-pixel acceptance threshold stay the same.
- Rewrote project documentation in Simplified Technical English (ASD-STE100).

### Fixed

- Relative PDF inputs now open synchronously in the working directory at the time of the call. File reads remain asynchronous. Changing directories during a conversion can no longer select a different input file. On Windows, open errors for relative inputs show the relative path that the caller supplied.
- When an output write fails with `ENAMETOOLONG`, the error message now tells you to shorten the output filename or its parent directory path. The error keeps the original `code`, `errno`, `path`, `syscall`, and `cause`.
- Development tooling only (no change to the published package): `release:postcheck` now retries registry lookups for up to 5 minutes (21 attempts, 15 seconds apart) instead of 27 seconds while waiting for npm to index a newly published version.

## [4.3.0] — 2026-10-27

### Added

- A process warning with code `PDF_TO_PNG_WASM_MISSING`, emitted at most once per thread (the library runs the check on the main thread only, so normally once per process) when `jbig2.wasm` or `openjpeg.wasm` is missing from the `wasm` folder of the installed `pdfjs-dist` package, for example after a damaged or pruned install. Without those files, images that use CCITT, JBIG2, or JPEG 2000 compression may render blank, or decode more slowly through the pdf.js JavaScript fallback where it is available. The check only detects missing files, not decode errors. To silence only this warning, run Node with `--disable-warning=PDF_TO_PNG_WASM_MISSING` or add that flag to `NODE_OPTIONS`; `--no-warnings` would hide every process warning. Metadata-only requests skip it.
- Regression fixtures for CCITT, JBIG2, and JPEG 2000 images (`test-data/wasm/`, produced by `scripts/generate-wasm-fixtures.ts`), and `__tests__/pdfjs.assets.test.ts` exact-checks the `wasm` folder and the set of top-level `pdfjs-dist` directories as well as the CMaps and standard fonts, so a new asset folder fails the test until it is reviewed.
- The CLI reads the PDF password from the `PDF_TO_PNG_PASSWORD` environment variable when `--pdf-file-password` is not given. The flag wins when both are set, and an empty variable counts as unset.
- A process warning with code `PDF_TO_PNG_DISABLE_FONT_FACE_IGNORED`, emitted at most once per thread (the library normally runs it on the main thread only, so once per process) when `disableFontFace: false` is passed (see Changed). To silence only this warning, run Node with `--disable-warning=PDF_TO_PNG_DISABLE_FONT_FACE_IGNORED`.
- A `SharedArrayBuffer` created in another realm (for example inside `node:vm` or `isolated-vm`) is now accepted as input and copied into unshared memory, like a `SharedArrayBuffer` from the current realm. It was previously rejected with `Unsupported buffer type: [object SharedArrayBuffer]`.

### Changed

- The pdf.js asset folders (`cmaps`, `standard_fonts`, `wasm`) are now read from the installed `pdfjs-dist` package instead of from `./node_modules/pdfjs-dist` under the process working directory. Whenever `./node_modules/pdfjs-dist` did not exist under the working directory (for example a process started outside the project root, `npx pdf-to-png-converter`, or pnpm's default non-hoisted layout), pdf.js could not find the standard-font data or the CMaps. Text in non-embedded standard fonts fell back to substitute fonts. Text whose font needs a predefined CMap (common in CJK documents) was not drawn at all, because pdf.js replaces a font whose CMap fails to load with an `ErrorFont` that draws nothing. That text now renders with the correct fonts, so PNG output can change for those users. If `pdfjs-dist` cannot be resolved, conversion now throws an error that names `pdfjs-dist` and the path it searched from. The package location is resolved once and cached; there is no working-directory fallback and no new option.
- CCITT, JBIG2, and JPEG 2000 images now decode, so they now reach the memory cost and size limit that every image filter, Flate and DCT included, already had. pdf.js decodes each image into a temporary canvas of about 8 bytes per declared image pixel on each thread that renders a page (the main thread, or each worker with `renderInWorkerThreads`), and a declared image of about 537 million pixels or more gets a canvas that ignores all drawing, so it is silently left out of the page (with `@napi-rs/canvas` 1.0.11 and earlier this rejected the whole conversion; see its entry below), except for JPEG 2000 above a size limit of pdf.js's own, which pdf.js decodes at a reduced resolution with a warning at `VerbosityLevel.WARNINGS`. The memory cost and the size limit are not new. What is new is that CCITT, JBIG2, and JPEG 2000 images, which can declare such sizes from even smaller files, now hit them instead of rendering blank (measured: a 23000×23000 image decodes at about 4 GB and, with `@napi-rs/canvas` 1.0.13, takes about 54 s; a 23200×23200 image and an A0 bilevel scan at 600 dpi, 19866×28087, are left out of the page). The wasm decoders add their own memory: each instance (JBIG2/CCITT and JPEG 2000) is capped at 2 GiB of wasm heap, and every worker thread has its own instance. For untrusted PDFs, set container memory limits and per-job time limits. On the main thread (the default mode and `processPagesInParallel`) pdf.js decodes images one at a time, so the peak stays near one image whatever the concurrency (measured: three 20000×20000 images peak at 3.3 GB, the same as one). With `renderInWorkerThreads` every worker decodes at the same time with its own memory, so the peak multiplies (measured at 20000×20000: 2 workers 6.3 GB, 4 workers 12.5 GB); lower `concurrencyLimit` to limit that. A separate follow-up will consider a pdf.js `maxImageSize` limit for all image filters (`BACKLOG.md` SEC-004).
- Upgraded `pdfjs-dist` from `~6.2.108` to `~6.4.299`. The project's public API, defaults, `legacy/build/pdf.mjs` import, and worker integration are unchanged; asset-folder lookup changed separately (see above). The file names in the `cmaps`, `standard_fonts`, and `wasm` folders and the set of top-level package folders are the same as in 6.2.108 (the package gained four files, none in an asset folder), so the exact layout check in `__tests__/pdfjs.assets.test.ts` passes; the `jbig2.wasm` and `openjpeg.wasm` decoders and their JavaScript fallbacks were rebuilt under the same file names (upstream 6.4 updated both decoders: mozilla/pdf.js#21980, #22049). Upstream 6.3 includes rendering changes affecting fonts, annotations, XFA, and JPEG handling, plus updates to the bundled Liberation-font and pdf.js qcms license files. Upstream 6.4 applies the `/TR` and `/TR2` transfer functions in Node through a software fallback (mozilla/pdf.js#21912), fixes RGB image conversion in Node (wrong colours in the last one to three pixels of some images, and a slowdown, quadratic in image height, that made scanned pages up to about 10 times slower to render from 6.1 on, including the 6.2.108 that 4.2.1 shipped with; mozilla/pdf.js#22036), and tightens its limits on malformed input: cumulative CMap range entries, CFF INDEX and FDArray parsing, xref stream field widths, and tiling patterns with tiny steps (mozilla/pdf.js#21989, #22037, #21987, #22012). A malformed PDF that rendered before can therefore be rejected or render differently. On one machine, 118 page renderings of the PDFs in `test-data/` and `test-data/wasm/` (all but the two password-protected ones; viewport scale 1 and 2, except scale 1 only for `10-page-sample.pdf`, `TAMReview.pdf`, and pages 1 to 3 of `large_pdf.pdf`) were byte-identical between `pdfjs-dist` 6.2.108 with `@napi-rs/canvas` 1.0.8 and `pdfjs-dist` 6.3.289 with 1.0.9, and moving from 6.3.289 to 6.4.299 (`@napi-rs/canvas` 1.0.13 in both runs) changed one of them, page 2 of `large_pdf.pdf`, by one pixel. The visual-comparison suites pass against the existing reference images on macOS with Node.js 22.13 and 24. The larger PNG differences come from `@napi-rs/canvas` (see the next entry).
- Upgraded `@napi-rs/canvas` from `~1.0.8` to `~1.0.13`. PNG bytes can differ (the 1.0.12 release notes list Chrome-matching text rasterization and Skia raster changes). The measurements in this and the next three entries come from one machine (macOS, Apple Silicon, 16 GB); Linux and Windows were not measured. On the 118 renderings above, 1.0.13 against 1.0.9 (`pdfjs-dist` 6.3.289 in both) left 67 byte-identical and changed 49 only below the comparison threshold (anti-aliasing of text; `pixelmatch` at its default 0.1 counts no mismatched pixel), and two changed perceptibly, the scaled CCITT G4 fixture and its Flate control, by 135 of 46,800 pixels each. The test suites pass on macOS with Node.js 22.13 and 24 (the stored reference PNGs are compared with a tolerance of fewer than six mismatched pixels, and the wasm fixtures with their Flate controls, which changed together).
- Rendering is faster with `pdfjs-dist` 6.4.299 and `@napi-rs/canvas` 1.0.13 together, almost all of it from `pdfjs-dist`. On the same 118 renderings, after a warm-up pass, the median of three interleaved runs (each the median of three timed passes) was 2.4 s against 4.2 s with the versions of 4.2.1 (`pdfjs-dist` 6.2.108 with `@napi-rs/canvas` 1.0.8; `pdfjs-dist` 6.3.289 with 1.0.9 took 4.3 s). The three pages of `large_pdf.pdf` in the set (one has a 2671×2838-pixel JPEG) took 0.82 s against 2.4 s because of the `pdfjs-dist` 6.4 RGB image fix described above, and the other fixtures together took 1.6 s against 1.9 s. With `pdfjs-dist` 6.3.289 held, `@napi-rs/canvas` 1.0.13 alone shortened the total by about 3%. Converting all 12 pages of `large_pdf.pdf` took 2.7 s instead of 8.8 s with `pdfjs-dist` 6.3.289 and 1.0.9, so `renderInWorkerThreads` (pool of 4) now speeds it up by about 2.4× (1.1 s) instead of about 3.4× (2.6 s).
- Decoding a very large image is slower with `@napi-rs/canvas` 1.0.13, and the cost comes from `@napi-rs/canvas`, not from `pdfjs-dist`: at 529 million pixels `pdfjs-dist` 6.3.289 took 3.8 s with `@napi-rs/canvas` 1.0.9 and 54 s with 1.0.13, and `pdfjs-dist` 6.4.299 with 1.0.13 took 54 s (medians of two runs). With `pdfjs-dist` 6.4.299 and 1.0.13 against `pdfjs-dist` 6.3.289 and 1.0.9, in medians of three interleaved runs (five for the smallest size), a 1-bit Flate image of 36 million pixels (a 600 dpi A4 scan has 35 million) took 0.48 s at a peak of 0.63 GiB against 0.46 s and 0.45 GiB, 144 million pixels 1.4 s (2.0 GiB) against 1.0 s (1.4 GiB), 256 million 3.0 s (2.6 GiB) against 1.7 s (2.4 GiB), 400 million 9.0 s (3.4 GiB) against 2.6 s (3.1 GiB), and 529 million 54 s (3.5 GiB) against 3.5 s (3.2 GiB); a CCITT G4 image of 529 million pixels took 53 s (3.2 GiB) against 3.5 s (3.0 GiB). Single runs varied by up to about 30% around these medians.
- A declared image of about 537 million pixels or more is now silently left out of the page instead of rejecting the conversion. An image of more than 536,870,911 pixels needs a canvas of more than 2^31-1 bytes (4 bytes per pixel). Up to `@napi-rs/canvas` 1.0.11 creating that canvas threw `Create skia surface failed` and `pdfToPng()` rejected the whole conversion. From 1.0.12 the canvas is created and ignores all drawing, so the conversion resolves with the image missing from the page and no error or warning, even at `VerbosityLevel.WARNINGS`. Measured on `pdfjs-dist` 6.4.299 with 1.0.13 and a 23200×23200 declared image as a 1-bit Flate, a JPEG, a CCITT G4, and a JBIG2 image: the page stayed white, in 1 to 10 s and at most 2.7 GiB, while the JPEG and JBIG2 images at 23160×23160 were drawn. With `pdfjs-dist` 6.3.289 and `@napi-rs/canvas` 1.0.9 the JBIG2 file was rejected with `Create skia surface failed`. JPEG 2000 above a size limit of pdf.js's own is decoded at a reduced resolution with a warning, so it is not affected. Page canvases are unaffected, because `MAX_CANVAS_PIXELS` still rejects an oversized page before a canvas is allocated. Now that this failure is silent, the follow-up on bounding the declared image size (`BACKLOG.md` SEC-004) matters more.
- Added an exact package-layout regression for the CMaps and standard fonts consumed from `pdfjs-dist`, so future dependency updates must explicitly review asset additions, removals, and renames.
- Refreshed the development-only toolchain ranges, with no runtime, type, or API change to the published package. Vitest and `@vitest/coverage-v8` moved from `^4.1.11` to `^5.0.5` and `png-visual-compare` from `^6.3.0` to `^7.2.1`, both major upgrades: `png-visual-compare` 7 moves its optional `vitest` peer range from `>=4.1.0 <5` to `>=5.0.0 <6` and, from 7.0.1, vendors its `pixelmatch` kernel, so the `pixelmatch` package is no longer installed. `@types/node` moved from `^26.3.0` to `^26.6.5`, `@typescript-eslint/eslint-plugin` and `@typescript-eslint/parser` from `^8.68.0` to `^8.72.1`, ESLint from `^10.9.1` to `^10.13.0`, `lint-staged` from `^17.3.0` to `^17.6.0`, and Prettier from `^3.9.6` to `^3.9.10`. The SHA-pinned workflows now use `actions/setup-node` v7.1.0 (was v7.0.0) and `actions/upload-artifact` v7.0.2 (was v7.0.1); `actions/checkout` stays at v7.0.1.
- Byte-array input is now limited to real `Array`s, for example the `data` field of a `Buffer` that went through `JSON.stringify` and `JSON.parse` (an `Array` created in another realm also qualifies). Any other object that merely carries a numeric `length`, such as `{ length: n }`, an `arguments` object or a `String` object, is rejected with `Unsupported buffer type: <tag>` (`[object Object]` for a plain object) instead of being copied element by element. An object that only forges the `ArrayBuffer` or `SharedArrayBuffer` tag with `Symbol.toStringTag` is rejected the same way, and a cross-realm buffer is now checked against its real size even if its `byteLength` property was shadowed. See Security.
- A string input longer than 4096 characters is now rejected before any filesystem access with `Input PDF path is too long (over 4096 characters). A string is read as a file path; pass PDF bytes as a Buffer or Uint8Array.` Such a string used to be passed to `open()`. Windows extended-length paths longer than 4096 characters can no longer be passed as a string; pass the bytes or a shorter path.
- `pagesToProcess` must now be a real `Array`. Typed arrays, `Buffer`s, `Set`s, strings and array-likes are rejected up front with `pagesToProcess must be an array of positive integers`, and a sparse array with `pagesToProcess contains invalid page number: undefined`. Before, a typed array or `Buffer` was accepted and gave numeric `name` values, a `Set`, a string or an array-like failed with a raw `TypeError`, and the holes of a sparse array were skipped silently.
- An output file name longer than 255 units (UTF-16 code units on macOS and Windows, UTF-8 bytes on other hosts) now fails at preflight, before the output folder is created or any page is rendered, with `Output file name must be at most 255 UTF-16 code units, received N.` (`UTF-8 bytes` where bytes are counted). A long PDF file name or `outputFileMaskFunc` result used to reach `open()` and fail with a raw `ENAMETOOLONG` that named the absolute path, after the folder existed and sometimes after earlier pages were written, so `err.code === 'ENAMETOOLONG'` no longer appears for these names. In-memory and metadata-only results are unaffected.
- The duplicate output filename check now folds names under Unicode rules instead of only `toLowerCase()`: NFC and NFD spellings, sharp s and `SS`, sigma and final sigma, capital sharp s, ligatures and lone surrogates count as one name, and such pairs fail with `Duplicate output filename` before the output folder is created, on every platform. They used to pass the check, so on a filesystem that treats them as one file (APFS, for example) the conversion created the folder, wrote one page and failed with a raw `EEXIST`. The check is conservative: pairs that a case-sensitive, normalization-sensitive filesystem keeps apart, such as `straße.png` and `STRASSE.png`, are rejected too, as `Page.png` and `page.png` already were.
- Reported and rendered `width` and `height` no longer lose a pixel to floating-point noise: a length up to 1e-6 px below an integer now counts as that integer. A 612 × 792 pt Letter page at `viewportScale: 350 / 72` now gives 2975 × 3850 instead of 2974 × 3849. The widths at 110 and 220 dpi (935 and 1870, were 934 and 1869), decimal scales such as 0.29 on a 100 pt page (29 px, was 28) and about 6 to 7% of fit-to-size scales (`target / pageLength`) were one pixel short in the same way; a genuine fraction is still floored: a 7-decimal scale `4.8611111` on 612 pt is still 2974.
- An in-memory conversion with `returnPageContent: false` and a `returnMetadataOnly` request used to resolve for a page whose floored width or height exceeds 1,000,000 px, because the first encodes no PNG, the second renders nothing, and `MAX_CANVAS_PIXELS` bounds only the area. They now reject with the per-side limit error described under Fixed, like every other mode, because that page can never become a PNG.
- An explicit `disableFontFace: false` (API option or `--disable-font-face false`) is now ignored: pdf.js always gets `true`, on the main thread and in worker threads, and a one-time process warning says so (see Added). pdf.js has no Font Loading API in Node.js, and `false` used to be forwarded to it, which drew text in embedded fonts as missing-glyph boxes. With `true` pdf.js draws glyphs as paths, and embedded fonts are still used.
- The CLI now rejects more than one positional argument with a usage error (usage text, exit code 1) that lists every argument it received. Before, everything after the first argument was dropped silently: a shell glob such as `*.pdf` converted only the first file and exited 0, and a stray value after a flag that takes none (`--use-system-fonts false`, `--silent false`, `--render-in-worker-threads 0`) was ignored while the flag stayed on. Scripts that pass extra arguments now fail.
- The CLI now writes the console output of pdf.js on the main thread during a conversion to stderr in every mode, including the `Info:` lines printed at `--verbosity-level 5`. Before, the `Info:` lines and other `console.log` and `console.info` output went to stdout (`Warning:` lines already went to stderr), so `--return-metadata-only --verbosity-level 5` printed them in front of the JSON (for example `Info: (while reading XRef): ...` for a PDF with a damaged xref), the output could not be parsed, and the exit code stayed 0. Output written by worker threads (`--render-in-worker-threads`) keeps using the worker's own console, which still reaches stdout.
- Development tooling only, with no change to the published package. `npm run lint` now fails on warnings (`eslint . --max-warnings 0`), leaves undefined names and redeclarations to `tsc` (so valid Node globals and function overloads no longer fail lint), and treats `no-var`, `prefer-const`, `prefer-rest-params` and `prefer-spread` as errors; `scripts/` is now type-checked by `build:test` and `build:strict` and linted (`scripts/benchmark.ts`, which imports the built `out/`, is linted without type information and not type-checked). The pre-commit hook runs ESLint (`--max-warnings 0`) and Prettier on staged TypeScript in `src/`, `__tests__/` and `scripts/` and Prettier on staged `js`, `mjs`, `cjs`, `json`, `md`, `yml` and `yaml` files and `.prettierrc`, and `release:precheck` P4 requires every `main`, `types`, `bin` and `exports` target in the tarball and `#!/usr/bin/env node` as the first line of every packed `bin` file. The visual-comparison tests fail on a missing golden PNG instead of creating it from the render under test (`UPDATE_GOLDENS=1` creates one on a developer machine, never when `CI` is set and never over an existing golden, and the `createExpectedFileIfMissing` option of the `comparePNG` test helper is removed), and a new `Require unchanged test fixtures` CI step fails the Ubuntu matrix jobs if a run leaves a new or modified file under `test-data/`. `.editorconfig` no longer asks for 2-space YAML (Prettier uses 4 for YAML), `.gitignore` also ignores `.env.*` (except `.env.example`), `.npmrc` and the root `output/` and `tmp/`, and `.dockerignore` drops the stale `TASKS.md` and excludes `.npmrc`, `bench-results` and `coverage`.

### Fixed

- CCITT and JBIG2 images rendered as blank areas with no error, starting with `pdfjs-dist` 5.7.284: library 4.0.0 to 4.2.1, and library 3.7.0 and 3.7.1 on fresh installs without a lockfile (their `^5.3` ranges resolve to 5.7.284). pdf.js decodes them only through wasm files loaded from its `wasmUrl` document parameter, which the loader did not pass, and pdf.js swallows the decode error (it logs a warning only at `VerbosityLevel.WARNINGS` or higher). The loader now passes `wasmUrl`, which restores CCITT and JBIG2 output. It also loads the JPEG 2000 (JPX) decoder; JPX images had been blank since `pdfjs-dist` 5.0 (library 3.7.0 and later), and that decoder was only smoke-tested, not pixel-verified. ICC colour profile handling is unaffected in Node. Resolves issue #278. See Changed for the memory cost of decoding these images.
- A conversion of a PDF with CCITT, JBIG2, or JPEG 2000 images could stay pending forever, with no error, when another `pdfToPng()` call ran at the same time on the main thread and settled first, for example a malformed PDF or a metadata-only request. In CommonJS scripts the process then exited with code 0 without the conversion's result. Verified on library 4.2.1 (`pdfjs-dist` 6.2.108), where it also happened after an earlier successful conversion because the decoders never loaded there. Earlier releases on `pdfjs-dist` 5.x are likely affected too. This is pdf.js bug mozilla/pdf.js#22131, still present in `pdfjs-dist` 6.4.299. The first `pdfToPng()` call in each thread now decodes one tiny built-in image of each kind before it opens the caller's PDF, so pdf.js caches both wasm decoders while no other document is open. If that warm-up has not finished after 10 seconds, conversions go ahead without it. It adds about 60 ms to the first call and keeps about 350 KB of wasm bytes in memory, which pdf.js keeps anyway after its first decode. Worker-thread rendering was not affected. Resolves issue #288.
- A PDF of 2 GiB or more read from a path (possible only through the library API with a raised `maxInputBytes`; the CLI keeps the 256 MiB cap) is now read in `FileHandle.read` requests of at most 1 GiB. Previously the single whole-file request aborted the Node.js process (Node.js 22, and 24 up to 24.21) or threw a misleading `ERR_OUT_OF_RANGE` (24.22 and later), and on 24.22 and later a file whose size is a multiple of 4 GiB was returned as an empty buffer without an error.
- `pdfToPng(null)` and `pdfToPng(undefined)` (JavaScript callers; TypeScript rejects them at compile time) now reject with `Unsupported buffer type: [object Null]` and `Unsupported buffer type: [object Undefined]`, like every other input that is not a byte container, instead of `TypeError: Cannot read properties of null (reading 'byteLength')` (`of undefined` for `undefined`).
- A page write that fails after its output file was created (for example `ENOSPC`, `EDQUOT`, `EFBIG` or `EIO` on write or close) no longer leaves an empty or truncated PNG under its final name. The partial file is removed (best effort) and the original error is rethrown, so that page's file name can be written again; files of pages written before the failure stay in the folder, and an existing target (`EEXIST`) is still never touched. The removal happens only while the path still names the file this call created (same device and inode), which narrows but does not close the window in which a folder swapped in meanwhile could make it delete another file, so the output folder must still be one that untrusted users cannot modify. If the identity of the created file could not be read, it is left in place.
- A page whose floored width or height exceeds 1,000,000 px, the PNG encoder's per-side limit, is now rejected before a canvas is allocated, with `Canvas W×H px exceeds the 1,000,000 pixel per-side limit. Reduce viewportScale.` `MAX_CANVAS_PIXELS` bounds only the area, so a thin page such as 10,001 × 0.5 pt at `viewportScale: 100` (1,000,100 × 50 px) used to be drawn in full and then fail with an opaque `Get png data from surface failed` and raw libpng lines on stderr. A page over both limits keeps the pixel-limit message.
- `renderInWorkerThreads` now rejects with a real `Error` when pdf.js throws inside a worker thread. pdf.js exceptions (for example `UnknownErrorException` for a damaged page tree) are `instanceof Error` without being native errors, so they used to cross the thread boundary as plain objects: the library rejected with a non-`Error` and the CLI printed `[object Object]` under its `Error:` line instead of the pdf.js message. The rejection now carries the same `message` and `name` as in main-thread mode, and the `cause` when there is one; the error class and pdf.js-specific fields such as `details` and `code` are not carried across.
- `renderInWorkerThreads` inside an ESM bundle, where `__dirname` is undefined, now rejects with an error that names `pageRenderWorker.js` and says worker mode needs the unbundled `out/` directory of the installed package, instead of a bare `ReferenceError: __dirname is not defined`. Worker mode still cannot run from a bundle; the other modes, metadata-only requests and worker conversions that select no page are unaffected.
- A relative `outputFolder` is now resolved against `process.cwd()` when `pdfToPng()` is called, before any asynchronous work, so a later `process.chdir()` (including one made by another conversion's `outputFileMaskFunc`) cannot redirect the output. It used to be resolved only after the input was read and the document opened.
- `outputFolder: null` and `outputFileMaskFunc: null` are now treated as unset, like every other option, instead of failing with a raw `TypeError` after the input file was read and the document loaded. A non-string `outputFolder` or non-function `outputFileMaskFunc` now fails before the input file is read, with `outputFolder must be a string` or `outputFileMaskFunc must be a function`, instead of a raw `TypeError`.
- Starting the compiled CLI by a path without the `.js` extension (`node node_modules/pdf-to-png-converter/out/cli`) did nothing and exited 0, even for `--help`, an unknown option or a missing PDF. It now runs the CLI; relative paths and symbolic links (such as the npm `.bin` link) keep working, and `require()`-ing the module still does not start it.
- `--help` now matches the parser: `--enable-xfa` and `--disable-font-face` list the accepted `true`, `false`, `1` and `0`, `--disable-font-face` says that glyphs are drawn as paths and that `false` is coerced to `true` with a process warning, `--silent` says that the metadata JSON and errors are still printed, and a new Environment section lists `PDF_TO_PNG_PASSWORD`.
- Development tooling only, with no change to the published package. `release:postcheck` now reports npm's own error instead of "still unavailable after 10 attempts": it retries only while the package or version is absent (`E404` or no result), fails at once on any other registry error, names the last npm response when the attempts run out, and reports a visible version without a provenance attestation as "no provenance attestation" instead of retrying.

### Security

- Refreshed `package-lock.json` so `npm audit --audit-level=high` and `npm audit --omit=dev --audit-level=high` pass again, restoring the `Audit dependencies` CI step. The advisories were all in transitive, development-only dependencies of the build and test toolchain, so neither the published package nor its runtime dependencies (`pdfjs-dist`, `@napi-rs/canvas`) were affected. Within their existing ranges, `brace-expansion` moved from 5.0.9 to 5.0.12, `http-cache-semantics` from 4.2.0 to 4.3.0, `ip-address` from 10.5.0 to 10.7.5, `postcss-selector-parser` from 7.1.5 to 7.1.7, `source-map-js` from 1.2.1 to 1.2.2, and `undici` from 6.28.0 to 6.29.1.
- Updated Vitest and `@vitest/coverage-v8` to `^5.0.5` (see Changed), which resolves `vite` 8.3.5 and `@vitest/mocker` 5.0.5, so `npm audit --audit-level=high` passes again after advisories published on 2026-10-20 and 2026-10-21 had made the `Audit dependencies` CI step fail on `main` (`npm audit --omit=dev --audit-level=high` was not affected). They covered `vite` 8.3.0 to 8.3.2 (one high-severity advisory, GHSA-587h-7wmj-h5pm, in the `launch-editor` code that Vite bundles, and five rated low or medium: GHSA-698v-4r3x-3vcv, GHSA-r825-w8mm-5pxw, GHSA-9jrq-w75r-8gcw, GHSA-rq7h-c2jc-7f22, and GHSA-vfpm-58rq-9qcg) and `@vitest/mocker` 5.0.0-beta.1 to 5.0.2 (medium: GHSA-qxg6-89mg-rqv8 and GHSA-xp26-3454-mjgp). All of them were in transitive, development-only dependencies of Vitest, so neither the published package nor its runtime dependencies (`pdfjs-dist`, `@napi-rs/canvas`) were affected.
- `--pdf-file-password` puts the password in the process arguments, where other local users can read it in process listings and where audit logs and shell history keep it. The CLI now also reads the password from `PDF_TO_PNG_PASSWORD` (see Added), which avoids that exposure, and the CLI does not print the password value it was given. Quote a password that contains spaces: the usage error for a second path lists every stray argument.
- Byte-array input accepted any object with a numeric `length` and copied it element by element, so a 20-byte `{"length":268435456}`, which is exactly the default `maxInputBytes`, blocked the event loop for several seconds and raised memory use by about 3 GiB, and the 256 MiB of zero bytes it produced then kept pdf.js busy for tens of seconds more and, under the default Node.js heap limit, aborted the process with `JavaScript heap out of memory` (measured on macOS with Node.js 22.13 and 24.22). Only real `Array`s are copied now, and an object that merely carries a numeric `length`, which is all JSON can produce, is rejected at once (see Changed).
- A PDF passed as a base64 or text string by mistake is read as a file path, and the resulting `open()` error (for example `ENAMETOOLONG`) copied the whole string into its message and `error.path`, which put document content into logs and error reports. A string longer than 4096 characters is now rejected before any filesystem access, with a message that does not repeat it (see Changed); a shorter string can be a real path, so it still goes to `open()`, whose error names it.

## [4.2.1] — 2026-08-25

### Changed

- Consolidated conversion into one canonical `pdfToPng()` path. Option normalization, page planning, bounded main-thread scheduling, mode selection, output finalization, and document teardown now live together; the CLI delegates to that public API instead of a normalized internal core. The public package exports and option/result behavior are unchanged.
- Colocated one-consumer implementation details with their owners: pdf.js parameter mapping and portable asset URLs with the loader, page identity with main-thread finalization, worker protocol types with the pool, and public declarations in `src/types.ts`. The source tree is reduced from 27 to 11 TypeScript modules without removing execution modes.
- Reworked `npm run bench` around fresh child processes, structured Node IPC, and the published interface. It now records wall time, CPU time, and process peak RSS for configurable page counts and default, parallel, worker, file, and metadata modes without presenting lifetime high-water deltas as conversion memory growth.
- Added an explicit `npm run check` CI/publish gate for both type-checks, formatting, lint, production licenses, and coverage tests. A plain `npm test` now runs the coverage suite without an implicit build/tooling chain.
- Raised the enforced V8 coverage floor to 98% for statements, lines, functions, and branches, including the production worker entry through in-process protocol coverage.
- Expanded regression coverage for worker startup, dispatch, fatal ordering, queued and malformed responses, growing file inputs, non-`Error` CLI failures, portable pdf.js factory URLs, Windows output-path escape detection, and missing renderer content in file mode. The clean suite reaches 99.78% statements, 99.68% branches, 100% functions, and 99.77% lines.
- Refreshed dependency ranges, including `@napi-rs/canvas` from `~1.0.3` to `~1.0.8`, Vitest and `@vitest/coverage-v8` from `^4.1.10` to `^4.1.11`, ESLint from `^10.8.0` to `^10.9.1`, and `@types/node` from `^26.1.2` to `^26.3.0`, plus compatible typescript-eslint, lint-staged, and visual-comparison tooling updates. The publish workflow now pins npm 12.0.2.
- Removed the obsolete `brace-expansion` override after refreshing the audited lockfile, moved the publisher's npm pin from package metadata to the workflow, and recorded the permitted `fsevents@2.3.3` lifecycle script in `allowScripts`.
- CI now validates the supported Node.js floor (22.13) as well as the Node.js 24 development and publishing line, including a Node.js 24 Windows native smoke run.

### Fixed

- Page cleanup now covers viewport and canvas-allocation failures, a created canvas is destroyed even when page cleanup throws, and worker-pool settlement waits for both main-thread page finalization and the promise returned by `Worker.terminate()`. A teardown-only termination failure no longer discards otherwise successful page results.
- Duplicate output-name detection is now linear rather than repeatedly copying the accumulated page list for every collision.
- The CLI again validates semantic options before printing progress, then emits its processing and output-folder banners before conversion work starts. Its fail-fast pass returns the normalized snapshot used for CLI-only policy, and typed usage/conversion errors replace message and `cause` sniffing. `pdfToPng()` still revalidates at the public boundary; the small duplicate pass replaces the former normalized internal-core coupling.
- Main-thread and worker schedulers now call one shared lowest-index error selector, keeping their deterministic page-error policy aligned. Main-thread limit selection and worker-mode selection each have one source of truth.
- Release prechecks now require the worker-thread entry and root type declarations in the dry-run tarball, catching incomplete packages before publication.
- Release prechecks and postchecks now accept both npm 11's direct `npm view --json` values and npm 12's one-element array envelope. This prevents the precheck from misclassifying an already-published version as new and keeps post-publish version, dist-tag, and provenance verification working under the pinned npm 12 toolchain.
- Vitest discovery is now anchored to the root `__tests__/` directory. Hidden nested worktrees created by local review tools are no longer collected as a second copy of the suite, preventing concurrent integration tests from deleting or exclusively creating the same files under `test-results/`.
- The Node.js test matrix now feeds a stable aggregate `ubuntu` status check, preserving the context required by `main` branch protection while retaining separate Node.js 22.13 and 24 results.

### Security

- Path inputs are opened once with nonblocking read-only flags, then checked and bounded-read through that same file handle. This closes the previous path-swap gap between `stat()` and `readFile()`, rejects special files without blocking on FIFOs, and prevents a growing file from allocating beyond `maxInputBytes` before rejection.
- Disk filenames are validated before folder creation as well as at the write boundary, including NUL, empty names, and `"."` / `".."` aliases. Windows preflight also rejects invalid characters and control bytes, alternate data streams, reserved device basenames (including the documented `COM¹`–`COM³` and `LPT¹`–`LPT³` aliases), and trailing dots/spaces before output I/O. The host-separator predicate again has one owner shared by naming and writing. Output documentation now states the residual directory-inode replacement race accurately instead of claiming canonical-path equality is atomic.

### Removed

- Removed the one-implementation `OutputSink` / `FilesystemSink`, `PageMode`, page orchestrator, normalized-core wrapper, mapper/path helper files, internal type barrels, and standalone worker/canvas protocol files.
- Removed generated `CODEMAP.md` and its 732-line generator/checking path; the maintained architecture guide now documents the compact live module tree directly.

## [4.2.0] — 2026-07-29

### Added

- **`renderInWorkerThreads`** (default `false`, CLI flag `--render-in-worker-threads`): pages are rasterized and PNG-encoded in a pool of Node.js worker threads, giving true multi-core parallelism. `processPagesInParallel` only interleaves pages on a single JS thread — rasterization itself never runs concurrently there — so on CPU-bound documents (large embedded images, complex vector art) it cannot use more than one core; worker mode can. Measured ~3× end-to-end on a 12-page image-heavy document with the default pool of 4. The pool size is `concurrencyLimit` (same `1..16` bound, same validation, which now also applies when only `renderInWorkerThreads` is set). Each worker loads its own copy of the document, so the cost is roughly one PDF copy plus one pdf.js instance of memory per worker, one additional copy of the input retained on the main thread for the duration of the conversion, and a few hundred milliseconds of pool startup per conversion — it pays off on multi-page, render-heavy work and can be slower than the default for small documents. Rendered pixels are identical to single-threaded mode and results are still returned in page order. Page filtering, output-name resolution, duplicate-name detection, and all file writes stay on the main thread, so disk output goes through the same `OutputSink` and the same SEC-001/002/003 path-security guards as every other mode. `outputFileMaskFunc` is fully supported (names are resolved before dispatch). Takes precedence over `processPagesInParallel`; ignored when `returnMetadataOnly` is `true`, since metadata extraction does not render.
- A "Performance Notes" section in the README covering pipelined processing, libuv threadpool sizing (`UV_THREADPOOL_SIZE`), strict serial processing, and when multi-core rendering pays off.
- `npm run bench`, an on-demand benchmark harness (`scripts/benchmark.ts`) used to size the sequential pipeline window and to measure worker-thread mode. Dev-only — the published tarball still ships `out/` alone.

### Changed

- **Sequential (default) processing is now pipelined.** Pages previously ran in a strict one-at-a-time loop; they now run through the same sliding-window scheduler as parallel mode with a fixed window of `SEQUENTIAL_PIPELINE_WINDOW` (`3`), so the off-thread PNG encode (`canvas.encode('png')`, on the libuv threadpool) and the disk write of a finished page overlap the next page's render on the JS thread. The returned `PngPageOutput[]` is still strictly page-ordered and rendered pixels are unchanged, but three side effects are observable: files may **finish writing out of page order** (consume the resolved, ordered array rather than directory-watch order); when a page fails, pages already in flight run to completion before the returned promise rejects; and peak canvas memory is up to three live canvases instead of one. For strictly one page in flight — minimal memory, strict on-disk ordering — use `processPagesInParallel: true` with `concurrencyLimit: 1`, a sliding window of exactly one page. The window size of 3 was chosen by paired A/B measurement: PNG encode costs roughly 2× render on text-heavy documents, and a second in-flight encode recovered a consistent ~2–5% median end-to-end margin over a window of 2, while a window of 4 measured within noise of 3.
- The file-path input branch now hands its buffer to pdf.js **zero-copy**. `fsPromises.readFile` returns a freshly allocated `Buffer` that is never exposed to the caller, so pdf.js may safely transfer (detach) its underlying `ArrayBuffer` — one full copy of the PDF is no longer made on every conversion. The handoff is guarded on the view spanning its entire `ArrayBuffer` (`byteOffset === 0` and `byteLength === buffer.buffer.byteLength`), so a future pooled allocation sharing backing memory with unrelated data would fall back to the copy path; empty and detached buffers also take the copy path, so pdf.js still raises its clear "empty PDF" error instead of an opaque constructor `TypeError`. Caller-owned `Buffer` / `Uint8Array` / `ArrayBufferLike` inputs are unaffected and still copied defensively.
- `savePNGfile()` now performs a **single** `realpath` syscall per write instead of two. Because output filenames are guaranteed flat, the file's directory _is_ the output folder, so one fresh `realpath` of the output folder immediately before `open()`, compared for exact equality against the value captured at conversion start, detects any symlink swap or rename of the folder or its ancestors — equality is strictly stronger than the previous containment check. The SEC-001/002/003 threat model and all rejection messages are unchanged.
- Migrated `pdfjs-dist` from `~6.0.227` to `~6.2.108` and `@napi-rs/canvas` from `~1.0.0` to `~1.0.3`. No public API, default, asset-path, or import-path change; rendered PNG output is unchanged — the visual-comparison suites pass against the existing reference images.
- The development toolchain now type-checks and builds with the TypeScript 7 native compiler (`@typescript/native`, alias for `typescript@~7.0.2`), while the `typescript` package name is the official TypeScript 6 compatibility alias (`@typescript/typescript6`) that keeps the JS compiler API available to the codemap generator, ts-node scripts, and typescript-eslint. Dev-only change — no runtime, type, or API change to the published package.
- Replaced the unmaintained `license-checker` devDependency with `license-checker-rseidelsohn` and added a `brace-expansion@^5.0.8` override, clearing the high-severity advisories that made `npm audit --audit-level=high` — a gate in both the CI and publish workflows — fail. Dev-only; the override does not affect consumers, whose own root overrides govern their tree.
- An input value that is not a byte container at all — no numeric `length`, not an `ArrayBuffer.isView`, not an `ArrayBuffer`/`SharedArrayBuffer` (e.g. `{}` or a number) — is now rejected at the input seam with `Unsupported buffer type: <shape>` instead of being passed through to pdf.js, which reported it as `The PDF file is empty, i.e. its size is zero bytes.` — misleading, since the value is the wrong type rather than an empty document. The set of inputs that successfully convert is unchanged: cross-realm typed arrays and `ArrayBuffer`s (from `node:vm` / `isolated-vm`, where `instanceof` is realm-bound), `Uint8ClampedArray`, and byte array-likes such as the `data` field of a `Buffer` that round-tripped through JSON as `{ type: 'Buffer', data: number[] }` are all still accepted and normalized to `Uint8Array`. `DataView` input, which previously reached pdf.js and failed as an "empty" PDF, now converts. `maxInputBytes` is applied to array-like inputs, which carry no `byteLength` and previously escaped the cap.
- `release:postcheck` now runs a real conversion against the freshly published package, in worker-thread mode, and compares the result with single-threaded output (Q5). `renderInWorkerThreads` spawns `out/pageRenderWorker.js` by a path resolved inside the installed `out/` directory, and every in-repo test runs against the source tree where that file always exists — so a packaging change that dropped or relocated it would have broken worker mode for consumers with the whole suite still green. Q5 also asserts that worker entry exists in the installed package directly, so the check cannot silently degrade into comparing single-threaded output against itself. Release tooling only; no runtime or API change.

### Fixed

- The sliding-window scheduler now reports a **deterministic** error when several pages fail. It previously kept whichever rejection settled first, so with more than one page in flight the surfaced error depended on scheduling; it now collects failures by page index and throws the one with the lowest index, matching what a strict page-order loop would report. This applies to `processPagesInParallel` and, now that the default path is pipelined, to sequential conversions too.
- Conversions of very large page counts no longer risk a crash while assembling the result. Page outputs were appended with `push(...results)`, whose spread exceeds V8's maximum argument count once the array is large enough; the window result is now returned directly.

### Security

- `savePNGfile()` now rejects the output filename `"."` with the explicit `Output file name must be a plain filename, received: .` error. Under `join()`, `"."` collapses to the output folder itself and produced an empty relative path, so it slipped past the escaping-path checks and surfaced as a raw `EEXIST`/`EISDIR` from `open()` that **leaked the absolute output folder path** in the error message — the same path-disclosure failure mode SEC-001 and VAL-001 were introduced to prevent. Reachable through an `outputFileMaskFunc` returning `"."`. `".."` needs no twin guard: it resolves to the parent folder, which the existing escaping-relative-path check already rejects cleanly.

### Refactored

- Output-folder preparation moved from `pdfToPngCore` into `outputWriter`, which now exposes `resolveOutputFolder()` and `prepareOutputFolder()` returning an `OutputFolderHandle` (the resolved path plus the `realpath` baseline every write is checked against). `savePNGfile()` and `FilesystemSink` take that handle instead of two positional strings that callers had to keep in sync, and the whole SEC-001/002/003 threat model — folder creation, the baseline, and the per-write re-check that consumes it — now lives in one module. Call order is unchanged in both directions that matter: the path is still resolved against the CWD at conversion start, before any user-supplied `outputFileMaskFunc` can call `process.chdir()` and redirect a relative `outputFolder`; and the duplicate-output-filename check still runs before any output I/O, so a conversion that fails validation still creates no directory. Both invariants now have explicit regression tests. Internal only; `savePNGfile` is not part of the public API (resolves ARCH-012).
- The flat-filename predicate is now owned by a single module, `src/flatFilename.ts` (`containsPathSeparator` + `SEPARATOR_DESCRIPTION`), instead of being duplicated verbatim in `pageOrchestrator` and `outputWriter`. Both call sites keep their existing, distinct error messages. This predicate is load-bearing for SEC-001 — rejecting path separators is what closes the TOCTOU window on intermediate directory components — so a future fix landing in only one copy was a real risk (resolves ARCH-016).
- `getPdfFileBuffer()` now returns `Uint8Array` rather than `Uint8Array | ArrayBufferLike`, making `src/pdfInput.ts` the single owner of the shape handed to pdf.js. The `pdfFileBuffer instanceof Uint8Array ? … : new Uint8Array(…)` re-derivation is gone from both `getPdfDocument()` (whose parameter is now `Uint8Array`) and the worker-mode buffer copy in `pdfToPngCore`. Rendered output and the defensive-copy guarantees for caller-owned buffers are unchanged (resolves ARCH-014).

## [4.1.1] — 2026-06-19

### Fixed

- pdf.js CMap and standard-font factory URLs (`cMapUrl` / `standardFontDataUrl`) are now always emitted with forward slashes and a guaranteed trailing `/`, fixing every conversion on Windows. `normalizePath()` previously appended the OS path separator, so on Windows it produced a `\`-terminated, backslash-separated value; pdf.js validates these factory URLs with `getFactoryUrlProp`, which throws `Invalid factory url … must include trailing slash.` for any non-`/` terminator, breaking all rendering on Windows. POSIX output is byte-identical to before (the separator was already `/`). Resolves issue #173.
- The duplicate-output-filename pre-flight check (VAL-001) now detects collisions **case-insensitively**. Previously it compared resolved page filenames with exact string equality, so two names differing only in case (e.g. an `outputFileMaskFunc` returning `Page.png` for one page and `page.png` for another) passed the check. On case-insensitive, case-preserving filesystems — the default on macOS (APFS) and Windows (NTFS) — those names are the **same file**, so the second exclusive-create (`'wx'`) write failed with a raw `EEXIST` that left the first file on disk and **leaked the absolute output path** in the error message — exactly the partial-output + path-leak failure mode VAL-001 was introduced to prevent. The pre-flight now lower-cases names when keying, so the clean `Duplicate output filename "…" for pages …` error is thrown before any I/O on every platform; the reported name preserves the first-seen original casing. In-memory / metadata-only conversions (no `outputFolder`) still allow repeated names. This makes the "each processed page must resolve to a unique filename" guarantee hold portably regardless of the host filesystem.

### Changed

- The published npm tarball no longer ships `out/.tsbuildinfo`. `incremental` is disabled in `tsconfig.prod.json` (and the unused `tsBuildInfoFile` setting removed) — the `prebuild` step runs `clean`, which wipes `out/` before every build, so incremental compilation never had any effect here. Removing the file drops the tarball from 48 to 47 files (~45 kB → ~30 kB packed). No runtime, type, or API change.

## [4.1.0] — 2026-06-02

### Removed

- Removed the bespoke `NodeCanvasFactory` (`src/node.canvas.factory.ts`) and its tests. Rendering now uses pdf.js's built-in Node canvas factory (`PDFDocumentProxy.canvasFactory`, backed by `@napi-rs/canvas`) directly. The previous code selected this factory at runtime anyway — the `isNodeCanvasFactory()` duck-type guard always matched pdf.js's own factory, so the project's class and its `new NodeCanvasFactory()` fallback were never exercised on the render path. The `@napi-rs/canvas` dependency is unchanged (kept as a direct dependency so pdf.js's renderer is always able to load it). Rendered PNG output is unchanged — the visual-comparison suites pass. Resolves backlog item ARCH-015. pdf.js's `canvasFactory` is validated at runtime (it must expose callable `create`/`destroy`) rather than force-cast, the render path now asserts both the returned `canvas` and `context` are non-null before use, and `destroy()` receives the exact `CanvasAndContext` object pdf.js returned (preserving any internal fields it needs for cleanup).

### Fixed

- `outputFileMaskFunc` now rejects non-string return values before page processing. Previously truthy non-string values passed the separator check through implicit coercion and could escape into metadata results as a non-string `name`, violating the `PngPageOutput` contract.
- Parallel page processing now propagates a worker rejection whose reason is `undefined`. Previously `processPagesWithSlidingWindow()` used `undefined` as both the "no error" sentinel and a possible rejection payload, so that failure was swallowed and the conversion resolved with an `undefined` page result.
- `PngPageOutput.width` / `height` are now always integer pixel dimensions that match the rendered PNG. Previously they were reported straight from pdf.js's `PageViewport`, whose lengths are unrounded floats, while `@napi-rs/canvas` truncates fractional dimensions when it allocates the bitmap. Any PDF whose `viewportScale × pageDimension` was fractional therefore reported a non-integer size that disagreed with the actual image — e.g. a 595×842 pt (A4) page at `viewportScale: 1.5` reported `width: 892.5` for an 892 px-wide PNG. Both the render path (`renderPdfPage`) and the `returnMetadataOnly` path (`getPageMetadata`) now floor viewport lengths to pixels via the shared `toPixelDimension` helper, so the two paths agree and both match the bitmap. US-Letter assets (612×792) at integer scales are unaffected.
- A `viewportScale` small enough to floor a page to `0` px in either dimension now throws an actionable `"…cannot produce a valid image. Increase viewportScale."` error from both `renderPdfPage` and `getPageMetadata`, instead of returning a phantom `0×0` metadata result or surfacing an opaque canvas-factory `AssertionError`. The page is released before the render path throws.
- `returnMetadataOnly` (`getPageMetadata`) now enforces the `MAX_CANVAS_PIXELS` limit, matching `renderPdfPage`. Previously the oversized-page guard lived only on the render path, so a `viewportScale` whose viewport area exceeded the limit threw `"Canvas …×… px exceeds the … pixel limit. Reduce viewportScale."` on a real render but silently returned those (unrenderable) dimensions in metadata-only mode — a phantom result for a page that cannot be rendered, the same failure mode the floor-to-zero guard already prevents on both paths. The two paths now reject oversized pages with the identical message via the shared `canvasPixelLimitError` builder (mirroring `nonRenderableDimensionsError`).
- The `MAX_CANVAS_PIXELS` canvas-area guard now bounds the **rendered (floored) canvas** — `floor(viewportWidth) × floor(viewportHeight)` — instead of the unrounded fractional viewport area. Because the canvas is allocated with floored dimensions (via the shared `toPixelDimension` helper), a page whose un-floored viewport area slightly exceeded the limit while its actually-allocated bitmap fit within it was wrongly rejected with `"Canvas …×… px exceeds the … pixel limit. Reduce viewportScale."`. This affects a narrow `viewportScale` band — e.g. a 612×792 pt US-Letter page at `viewportScale ≈ 14.3636` produces an un-floored area of `100,000,739` px (over the `100,000,000` cap) but a real `8790×11375 = 99,986,250` px bitmap (under it), so the page is renderable yet was refused. Both `renderPdfPage` and the `returnMetadataOnly` path (`getPageMetadata`) now floor viewport lengths _before_ the area check, so the guard matches the bitmap actually allocated and the two paths stay symmetric. Pages that genuinely exceed the limit still throw the identical message on both paths, and peak canvas memory remains bounded at `MAX_CANVAS_PIXELS × 4 bytes ≈ 400 MB`.

### Security

- **SEC-001**: `outputFileMaskFunc` filenames are now rejected synchronously when they contain a `/` or `\` path separator, closing a residual TOCTOU window where a co-tenant with write access to `outputFolder` could swap an intermediate directory for a symlink between the `realpath(dirname(...))` check and the `open(..., 'wx')` call in `savePNGfile()`. The guard fires both in `resolvePageName` (early) and in `savePNGfile` (defense in depth). The existing flat-filename contract is unchanged.
- **SEC-002**: Added `PdfToPngOptions.maxInputBytes` (default `256 MiB` via `MAX_INPUT_BYTES`) bounding input PDF size. The path branch of `getPdfFileBuffer()` now runs `fs.stat()` before `fs.readFile()` and rejects (a) non-regular files (`/dev/zero`, FIFOs, sockets, character devices) and (b) inputs whose size exceeds `maxInputBytes`. The buffer / `Uint8Array` branch validates `byteLength` against the same cap. Together these block unbounded memory consumption from untrusted input paths and oversized buffers.
- **SEC-003**: `concurrencyLimit` now enforces an upper bound of `MAX_CONCURRENCY_LIMIT` (`16`) when `processPagesInParallel` is `true`. At the cap, peak in-flight canvas memory ≈ `16 × MAX_CANVAS_PIXELS × 4 bytes ≈ 6.4 GiB` — a defensible ceiling for typical service containers. Values above `16` (e.g. `Number.MAX_SAFE_INTEGER`) throw synchronously before any rendering starts. The default `4` and lower values are unaffected.

### Changed

- Migrated `pdfjs-dist` from `~5.7.284` to `~6.0.227`. pdf.js v6 removed `PDFDocumentProxy.destroy()`, so document/worker teardown now uses `pdfDocument.loadingTask.destroy()` (the `loadingTask` getter exists in both v5 and v6, and the removed `destroy()` previously delegated to it). The public API, default options, asset paths (`cmaps` / `standard_fonts`), the `legacy/build/pdf.mjs` import path, and rendered PNG output are all unchanged — the visual-comparison suites pass against the existing v5-generated reference images.
- CI now blocks on `npm run build:strict`; the strict type-check is no longer advisory. `continue-on-error: true` is removed from `.github/workflows/test.yml` and the dedicated CI "Strict type check" step is replaced by `pretest` gating (avoiding a double run on CI). `pretest` now runs `build:strict` alongside `build:test` — the two type-checks enforce different contracts: `build:test` (using `tsconfig.json`, no DOM lib) gates `src/` against accidental DOM globals (`document`, `window`) that production builds would reject; `build:strict` (using `tsconfig.strict.json`, `skipLibCheck: false` + DOM lib for `@napi-rs/canvas` type resolution) gates against upstream type regressions in `pdfjs-dist` / `@napi-rs/canvas`. Local `npm test` and `prepublishOnly` now gate on both.
- Improved README accuracy and usability for npm consumers, and simplified the package funding metadata so `npm fund` exposes the Buy Me a Coffee URL.

### Refactored

- Updated the stale version pin in the existing `@ts-ignore` suppression in `src/pageRenderer.ts` from `pdfjs-dist@~5.6.205` to `pdfjs-dist@~6.0.x` and clarified why `@ts-ignore` (not `@ts-expect-error`) is required for this site — the underlying type error is hidden by `build:test`'s `skipLibCheck:true`, which would cause `@ts-expect-error` to report as unused. Added a comment in `tsconfig.strict.json` explaining the intentional DOM-lib divergence from `tsconfig.json`. Added a "Strict type-check" section to `CONTRIBUTING.md` documenting the failure-handling playbook (default `@ts-expect-error` for self-cleaning; `@ts-ignore` exception for `skipLibCheck`-hidden errors).

---

## [4.0.0] — 2026-04-28

### Security

- Pinned GitHub Actions to full commit SHAs to prevent supply-chain attacks via mutable tags
- Added explicit `permissions: contents: read` to all workflows
- Added `npm audit --audit-level=high` step to CI and publish workflows

### Added

- `SECURITY.md` with vulnerability disclosure policy
- `CHANGELOG.md` (this file)
- `CONTRIBUTING.md` with contributor guide
- `.nvmrc` pinned to Node 22
- `.editorconfig` for consistent editor settings across contributors
- `.github/dependabot.yml` for automated weekly npm and GitHub Actions updates
- `docker-compose.yml` for local Docker test runs
- `prepublishOnly` script to prevent stale local publishes
- Pre-commit hooks via husky + lint-staged (ESLint + Prettier on staged files)
- `license-checker` as a pinned devDependency (replaces `npx license-checker`)
- `npm run test:license` step added to CI
- Coverage reports uploaded as workflow artifacts per Node version
- `pull_request` trigger added to test workflow

### Changed

- **Breaking (major):** `PngPageOutput` is now a discriminated union with `kind: 'metadata' | 'content' | 'file'`; consumers should branch on `kind` before using mode-specific fields like `path` or `content`
- Docker base image switched from `node:22.19.0` to `node:22.19.0-slim`
- Dockerfile now runs as non-root `node` user
- Dockerfile converted to multi-stage build with dependency layer caching
- `NODE_ENV=test` set in Dockerfile
- `dockerfile` renamed to `Dockerfile` (standard casing)
- CI matrix expanded to Node 20, 22, and 24
- Coverage thresholds raised: `lines: 90`, `functions: 90`, `branches: 85`
- `MAX_VIEWPORT_SCALE` and `MAX_CANVAS_PIXELS` moved from inline in `pdfToPng.ts` to `const.ts`
- CMap and font paths now resolved at call time in `propsToPdfDocInitParams` instead of at module-load time
- `pdfjs-dist` dynamic import cached at module level for repeated-call performance
- All optional properties in README options table now marked with `?`

### Fixed

- Wrong import path in `props.to.pdf.doc.init.params.test.ts` (`../src/types/...` → `../src/interfaces/...`)
- Split `import type { Canvas}` with missing space in `canvas.and.context.ts` merged into single import

### Refactored

- Extracted `processAndSavePage` helper to eliminate duplicated render+save logic in parallel and sequential paths
- Eliminated redundant `pngPagesOutput` outer array in `pdfToPng`
- Split `processPdfPage` into `getPageMetadata` (metadata-only path) and `renderPdfPage` (render path)
- Converted `pdf.to.file.test.js` (JavaScript, importing from `../out`) to TypeScript importing from `../src`

---

## [3.15.0] — 2026-03-31

### Fixed

- `viewportScale` maximum limit updated to 100; error messages updated accordingly
- Canvas pixel-area cap added to prevent OOM on extreme viewport scales
- `pageViewportScale` captured before first `await` to prevent mutation between validation and rendering
- `concurrencyLimit` fail-fast validation added; documents integer constraint
- Path-traversal prevention via segment-aware `..` check and symlink-escape guard in `savePNGfile`
- TOCTOU window narrowed: final `realpath` check added immediately before `writeFile`
- `pdfFile` parameter type widened to include `Uint8Array`; Buffer-to-Uint8Array conversion avoids redundant allocation

---

## [3.14.0] — 2026-02-26

### Added

- `returnMetadataOnly` option: returns page dimensions and rotation without rendering
- `concurrencyLimit` option for parallel page processing
- `outputFileMaskFunc` for custom page filename generation

### Changed

- Migrated canvas dependency to `@napi-rs/canvas` (pre-built binaries, no node-gyp)
- Updated `pdfjs-dist` to v5

---

## [3.7.0] — 2025-03-06

### Added

- `processPagesInParallel` option using `Promise.all` with configurable concurrency

---

## [3.3.0] — 2024-08-30

### Added

- `pagesToProcess` option to convert specific pages

---

## [3.0.0] — 2023-04-09

### Changed

- Module type changed to CommonJS (`"type": "commonjs"`)
- `"moduleResolution": "node16"` — `.js` extensions required in relative imports

---

## [1.0.0] — 2022-05-07

### Added

- Initial stable release
- `pdfToPng(pdfFile, options?)` public API
- File path and `ArrayBuffer` input support
- `outputFolder`, `viewportScale`, `pdfFilePassword`, `disableFontFace`, `useSystemFonts`, `enableXfa` options

[Unreleased]: https://github.com/dichovsky/pdf-to-png-converter/compare/v5.0.0...HEAD
[5.0.0]: https://github.com/dichovsky/pdf-to-png-converter/compare/v4.3.0...v5.0.0
[4.3.0]: https://github.com/dichovsky/pdf-to-png-converter/compare/v4.2.1...v4.3.0
[4.2.1]: https://github.com/dichovsky/pdf-to-png-converter/compare/v4.2.0...v4.2.1
[4.2.0]: https://github.com/dichovsky/pdf-to-png-converter/compare/v4.1.1...v4.2.0
[4.1.1]: https://github.com/dichovsky/pdf-to-png-converter/compare/v4.1.0...v4.1.1
[4.1.0]: https://github.com/dichovsky/pdf-to-png-converter/compare/8368a905c5c7c8ab71c8d04be8745da51cd4db05...v4.1.0
[4.0.0]: https://github.com/dichovsky/pdf-to-png-converter/compare/v3.16.0...8368a905c5c7c8ab71c8d04be8745da51cd4db05
[3.15.0]: https://github.com/dichovsky/pdf-to-png-converter/compare/release/v3.14.0...v3.15.0
[3.14.0]: https://github.com/dichovsky/pdf-to-png-converter/compare/release/v3.7.0...release/v3.14.0
[3.7.0]: https://github.com/dichovsky/pdf-to-png-converter/compare/release/v3.3.0...release/v3.7.0
[3.3.0]: https://github.com/dichovsky/pdf-to-png-converter/compare/release/v3.0.0...release/v3.3.0
[3.0.0]: https://github.com/dichovsky/pdf-to-png-converter/compare/release/v1.0.0...release/v3.0.0
[1.0.0]: https://github.com/dichovsky/pdf-to-png-converter/releases/tag/release/v1.0.0
