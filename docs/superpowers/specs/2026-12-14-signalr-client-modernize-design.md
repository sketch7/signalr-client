# signalr-client modernization (6.0.0): design

## Intent

Bring `@ssv/signalr-client` to current tooling and dependencies so it is cheap to maintain and consumed cleanly by our Angular apps (cosmowrench, blueprint.client). Ship as 6.0.0 (breaking); merging to `main` auto-publishes an rc.

## Goals

- Everything on latest: Nx via `nx migrate latest` + its migrations (no manual Nx bumps), everything else via `taze major`.
- Tooling: tsdown (build), Vitest latest (test), oxlint (lint), oxfmt (format). ESLint, Prettier and `@nx/rollup` removed.
- ESM-only package with a correct `exports` map and working typings.
- Linkable from sibling apps via the `@ssv/source` export condition, same as `@ssv/ngx.*`.
- Every `package.json` script runs green.
- Release notes reviewed; adopt cheap wins, list the rest as recommendations.

## Non-goals

- No behavioural changes to the hub connection API beyond what dependency majors force.
- No cosmowrench/blueprint dependency bump in this PR (that follows once the rc is published).

## Anti-goals

- Published package that resolves to `src/*.ts` for registry consumers (cosmowrench sets `customConditions: ["@ssv/source"]` globally, so a shipped `@ssv/source` entry pointing at a missing file breaks it).
- Hand-editing Nx versions or skipping its migrations.

## Approaches (decided)

- Breaking 6.0, ESM-only (picked) vs. 5.x dual CJS/ESM. Users are mostly our Angular apps, so no CJS consumers to keep.
- Keep Nx (picked) vs. drop Nx. Keeps `nx release publish` and the shared CD contract identical to ssv.ngx; tsdown/oxlint/oxfmt run as Nx command targets, Vitest via `@nx/vitest` if the migration offers it.

## Decisions

- `package.json`: `version` 6.0.0, `"type": "module"`, `exports` (`.` with `@ssv/source` → `./src/index.ts`, plus `types`/`default` for the built files), `sideEffects: false`. Drop `main`/`module`/`typings`/`files`.
- Peers: `rxjs >=7.8.0`, `@microsoft/signalr >=8.0.0`.
- Engines: Node >=24 (keep current volta pin approach).
- Publish root stays `dist`. `dist/package.json` is generated from the root one with the `@ssv/source` condition and dev-only fields stripped, and `exports` pointing at the built files.
- oxfmt config taken from `sketch7.arcane.archives/.oxfmtrc.json`. Formatting the whole repo goes in its own commit.
- Scripts: `build`, `test`, `lint`, `fmt`, `fmt:check`, `release`, `start` (watch), `tdd`. Remove dead ones (`__CI__`, `_pre-release-build`) unless the shared workflow needs them.
- TypeScript latest: `moduleResolution: bundler`, drop deprecated options (`baseUrl`, node10 resolution, etc.) per TS release notes.

## Verification

- Gates: frozen install, `fmt:check`, `lint`, `test`, type-checked `build`, `nx release publish --dry-run`, plus `publint` and `@arethetypeswrong/cli` via `pnpm dlx` (no new deps).
- Cosmowrench (throwaway worktree, nothing committed there):
  1. Packed: install the packed tarball; run cosmowrench client build, tests and lint.
  2. Linked: `link:../@ssv.signalr-client` override resolving via `@ssv/source`; run the same build and tests.

## Left to the builder

- How `dist/package.json` is generated (tsdown hook or small script, with a check that it has no `@ssv/source`).
- Exact oxlint rule set (start from defaults + TypeScript plugin; match what ESLint enforced).
- Whether `@ssv/tools` and `@types/node` are still needed.