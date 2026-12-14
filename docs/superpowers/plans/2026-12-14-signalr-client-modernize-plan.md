# signalr-client 6.0 Modernization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `@ssv/signalr-client` 6.0.0: latest deps, Nx-migrated, tsdown/Vitest/oxlint/oxfmt, ESM-only with a correct `exports` map, linkable via `@ssv/source`.

**Architecture:** Keep Nx (release + shared CD contract unchanged). Build/lint/fmt run as `nx:run-commands` targets (or inferred plugin targets if the Nx 24 migration provides them); tests via `@nx/vitest` if available. Publish root stays `dist`, with a generated `dist/package.json`.

**Tech Stack:** pnpm 12, Nx 24, TypeScript 6, tsdown, Vitest 5, oxlint, oxfmt, rxjs 7.8+, @microsoft/signalr 8+.

**Spec:** `docs/superpowers/specs/2026-12-14-signalr-client-modernize-design.md`

## Global Constraints

- `version`: `6.0.0`. `"type": "module"`. `sideEffects: false`.
- Peers: `"rxjs": ">=7.8.0"`, `"@microsoft/signalr": ">=8.0.0"`.
- Nx versions change ONLY through `pnpm nx migrate latest` + `pnpm nx migrate --run-migrations`. Never hand-edit Nx package versions.
- Non-Nx deps updated with `pnpm dlx taze major -w`, then `pnpm install`.
- No new runtime dependencies. Dev-only tools for checks (`publint`, `@arethetypeswrong/cli`) run via `pnpm dlx`, not installed.
- Shared CI (`sketch7/.github` `node-ci.yml@node-libs-v3`) runs `fmt:check`, `lint`, `build`, `test` (in that order); all four scripts must exist and pass.
- Published `dist/package.json` must NOT contain the `@ssv/source` condition.
- No behaviour changes to the public hub-connection API except those forced by dep majors (note each in the PR).

## Review Focus

1. Registry consumer with `customConditions: ["@ssv/source"]` (cosmowrench) → must resolve the built JS/d.ts, not `src/*.ts`. Pinned by the Task 5 dist-manifest check.
2. TypeScript consumer on `moduleResolution: bundler` importing `@ssv/signalr-client` and `@ssv/signalr-client/testing` (if exported today via `src/lib/testing`) → types resolve. Pinned by attw in Task 6.
3. `rxjs/operators` import under rxjs 7.8+ → still works (or switched to `rxjs`). Pinned by build + tests.
4. `src/lib/version.ts` is rewritten by CD (`version-replace-glob`) → file and its export format must stay intact.
5. Linked consumer (cosmowrench `link:`) → Angular build picks TS source and passes. Pinned by Task 7.

---

### Task 1: Version bump + Nx migration

**Files:** `package.json`, `nx.json`, `project.json`, `pnpm-lock.yaml`, files the migrations touch.

- [ ] Set `version` to `6.0.0`; commit `feat!: start 6.0.0`.
- [ ] `pnpm nx migrate latest` → `pnpm install` → `pnpm nx migrate --run-migrations` → delete `migrations.json`.
- [ ] If a migration fails on `@nx/rollup` (removed in Nx 24), note it and continue; the rollup target is replaced in Task 3.
- [ ] Commit `chore(deps): migrate nx to <version>`.

### Task 2: taze major

- [ ] `pnpm dlx taze major -w`; `pnpm install`. Keep peers per Global Constraints (taze must not lower them).
- [ ] Remove deps that no longer have a user after Tasks 3–4 (`eslint*`, `@typescript-eslint/*`, `prettier`, `@nx/rollup`, `@nx/eslint*`, `@ssv/tools` if unused, `@vitest/ui` only if `tdd` dropped).
- [ ] Commit `chore(deps): update dependencies to latest majors`.

### Task 3: Build with tsdown + package shape

**Files:** Create `tsdown.config.ts`; modify `package.json`, `project.json`, `tsconfig*.json`; create the dist-manifest step (tsdown hook or `tools/write-dist-package.mjs`).

- [ ] `tsdown.config.ts`: entry `src/index.ts` (+ testing entry if the package exposes one today), `format: ["esm"]`, `dts: true`, `outDir: "dist"`, `platform: "neutral"`, copy `README.md`, `LICENSE`.
- [ ] Root `package.json` `exports`: `".": { "@ssv/source": "./src/index.ts", "types": "./dist/index.d.mts|.d.ts", "default": "./dist/index.mjs|.js" }` (match tsdown's output names). Drop `main`, `module`, `typings`, `files`.
- [ ] `dist/package.json`: derived from root; strip `scripts`, `devDependencies`, `packageManager`, `volta`, `engines.pnpm`, and the `@ssv/source` condition; rewrite `exports` paths relative to `dist`. Add an assertion that fails the build if `@ssv/source` appears in the output.
- [ ] TS: `moduleResolution: "bundler"`, `module: "esnext"`; drop options TS 6 deprecates/removes (`baseUrl`, node10 resolution, etc.).
- [ ] `build` script: type-check (`tsc -p tsconfig.lib.json --noEmit`) + tsdown. `start`: tsdown `--watch`.
- [ ] Run `pnpm build`; expect `dist/` with ESM JS, d.ts, README, LICENSE and the clean `package.json`. Commit `build: switch to tsdown, esm-only exports`.

### Task 4: Lint, format, test tooling

**Files:** create `.oxlintrc.json`, `.oxfmtrc.json` (copy from `/home/steph/projects/sketch7.arcane.archives/.oxfmtrc.json`), `vitest.config.ts`; delete `.eslintrc.json`, `.eslintignore`, `.prettierrc`, `.prettierignore`, `vite.config.ts`, `tsconfig.lint.json` if unused.

- [ ] oxlint: TypeScript plugin, rules covering what `.eslintrc.json` enforced. `lint` = `oxlint`.
- [ ] oxfmt: scripts `fmt` (write) and `fmt:check`.
- [ ] Vitest latest: `vitest.config.ts` (node env, coverage v8 to `coverage/`). `test` via `@nx/vitest` or `vitest run`. `tdd` = `vitest --ui` only if `@vitest/ui` kept.
- [ ] Remove dead scripts `__CI__`, `_pre-release-build` (CD uses `pre-release-build` with `--if-present`).
- [ ] `.vscode` recommendations/settings: swap ESLint/Prettier for oxc.
- [ ] `pnpm lint && pnpm test` green; commit `build: oxlint, oxfmt, vitest`.
- [ ] `pnpm fmt`; commit separately `style: format with oxfmt`.

### Task 5: Dist manifest check (pins Review Focus 1)

- [ ] After `pnpm build`: `node -e` (or the build assertion) proves `dist/package.json` has no `@ssv/source`, has `"type": "module"`, and every `exports` path exists on disk. Must fail if any is broken.

### Task 6: Full gates + docs

- [ ] Run and capture output to `/tmp/signalr-modernize-gates.md`: `pnpm install --frozen-lockfile`, `pnpm fmt:check`, `pnpm lint`, `pnpm test`, `pnpm build`, every other script in `package.json`, `pnpm nx release publish --dry-run --tag rc`, `pnpm dlx publint ./dist`, `pnpm dlx @arethetypeswrong/cli --pack ./dist --profile esm-only`.
- [ ] Update README (install/peers, ESM-only, Node floor) and add a CHANGELOG 6.0.0 entry listing breaking changes.
- [ ] Commit spec + this plan under `docs/superpowers/`.
- [ ] Push branch, open PR to `main` titled `feat!: modernize tooling and dependencies (6.0.0)`.

### Task 7: Cosmowrench verification (second worker, after Task 6 pushes)

Throwaway worktree of `/home/steph/projects/sketch7.arcane.cosmowrench`; commit nothing there.

- [ ] Packed: `pnpm pack` from `dist`, install the tarball in cosmowrench, run client build, lint, tests.
- [ ] Linked: add `"@ssv/signalr-client": link:../@ssv.signalr-client` (path to the signalr-client worktree) to `pnpm-workspace.yaml` overrides, install, run the same build and tests; confirm resolution uses `src/index.ts`.
- [ ] Report results; remove the worktree.