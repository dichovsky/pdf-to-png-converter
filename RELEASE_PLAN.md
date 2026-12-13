# Release plan: v5.0.0

> **Status:** Prepared on 2026-12-03. Not tagged or published.

## Decision

Publish `5.0.0` as a major release. The only breaking change is the Node.js engine range: `>=22.13.0` in `4.3.0` becomes `>=24` in `5.0.0`, so Node.js 22 and 23 are no longer supported. Public exports, `pdfToPng(pdfFile, props?)`, `PdfToPngOptions`, `PngPageOutput`, `VerbosityLevel`, option defaults, and CLI flags are the same as in `4.3.0`. Runtime dependencies stay within their major versions (`pdfjs-dist` `~6.4.299` to `~6.5.438`, `@napi-rs/canvas` `~1.0.13` to `~1.2.1`), and the golden images are unchanged.

Behavior changes that users can see:

- A relative PDF path opens synchronously against `process.cwd()` at the time of the call. A later `process.chdir()` cannot select a different input file.
- An `ENAMETOOLONG` output write error has a longer message that tells the user to shorten the path. Its `code`, `errno`, `path`, `syscall`, and `cause` are preserved.

## Release scope

- Include all entries under `CHANGELOG.md` `[Unreleased]` in `## [5.0.0]`.
- Change only the version in `package.json` and `package-lock.json`, the changelog sections and links, and this file.

## Go/no-go criteria

Every item below must pass before release:

- `npm outdated --depth=0` reports no outdated direct dependencies.
- `npm audit` and `npm audit --omit=dev` report zero vulnerabilities.
- `npm run check` passes after `npm ci`, with at least 98% coverage across statements, branches, functions, and lines.
- `npm run build` outputs the CommonJS library, type declarations, CLI, and worker entrypoint in `out/`.
- `RELEASE_TAG=v5.0.0 npm run release:precheck` passes, and `npm pack --dry-run` lists only `out/`, `README.md`, `LICENSE`, and `package.json`.
- The CI checks pass on the release pull request.
- Every user-visible change after `v4.3.0` has an accurate entry in `CHANGELOG.md`.

## Cut sequence

1. Run `npm ci`, check dependencies and audit status, and review `CHANGELOG.md`.
2. Run `npm version 5.0.0 --no-git-tag-version`.
3. Move `[Unreleased]` entries to `## [5.0.0] — <release date>`, leave `[Unreleased]` empty, and update comparison links at the bottom of `CHANGELOG.md`.
4. Run `npm run check && npm run build`, `RELEASE_TAG=v5.0.0 npm run release:precheck`, and `npm pack --dry-run`.
5. Commit the changes, open the release pull request, and wait for CI checks to pass.
6. If the release date is not 2026-12-03, update the `## [5.0.0]` date before merge.
7. Merge the pull request and run `gh release create v5.0.0 --target <full merge SHA>`. Publishing the GitHub Release triggers `publish.yml` (`release:precheck` → `npm publish --provenance` → `release:postcheck`).

## Post-release verification

- Confirm `git rev-parse v5.0.0` matches the merge commit SHA.
- Confirm the `publish.yml` workflow succeeds.
- Verify `npm view pdf-to-png-converter dist-tags` shows `latest: 5.0.0` and `npm view pdf-to-png-converter@5.0.0 dist.attestations` includes the provenance attestation.
- Install `pdf-to-png-converter@5.0.0` with Node.js 24 in a temporary directory outside the repository and test `npx pdf-to-png-converter --version`, `--return-metadata-only`, and a library conversion.
- Confirm that installing on Node.js 22 shows an `EBADENGINE` warning (or fails with `engine-strict`).

## Recovery plan

If a regression is found, publish a `5.0.1` patch release. If `5.0.0` is critically broken, deprecate `5.0.0` on npm and point the `latest` dist-tag back to `4.3.0` while preparing `5.0.1`. Users on Node.js 22 stay on `4.x`. Do not delete git tags, rewrite release commits, or unpublish versions.
