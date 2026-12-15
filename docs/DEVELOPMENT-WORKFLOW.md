# Development workflow

Repository development requires Node.js >=24.15.0 (use the pinned version) and pnpm 12.29.0. This is a tooling requirement declared in `devEngines`; the published browser library declares no Node engine floor. Run `pnpm install --frozen-lockfile`, then `pnpm fmt:check`, `pnpm lint`, `pnpm test` and `pnpm build`. The build type-checks with the TypeScript 7 native `tsc` before tsdown emits the ESM package in `dist`, writes the `package.json` exports (with an `@ssv/source` condition for linked consumers and plain `dist` exports in `publishConfig`) and checks the packed package with publint and attw. Commit any `package.json` change the build makes. `pnpm start` rebuilds on changes; `pnpm tdd` runs the Vitest UI. Preview publication with `pnpm release --dry-run --tag rc`.

## TypeScript 6 and 7

`typescript` is aliased to `@typescript/typescript6`, so tools that load the TypeScript programmatic API (Nx, tsdown/rolldown-plugin-dts, Vitest, oxfmt) keep the TS 6 API. `@typescript/native` is the real TypeScript 7 package, so the `tsc` on PATH is the native compiler; `pnpm exec tsc -v` should print 7.x and the TS 6 compiler stays available as `tsc6`. See [Nx: TypeScript 7](https://nx.dev/docs/kb/typescript-7).

Oxlint runs type-aware rules and type checking (`options.typeAware`/`typeCheck`, via `oxlint-tsgolint`) against the root `tsconfig.json`, which is strict and covers `src` and the root config files. This overlaps the `tsc --noEmit` steps in the build and test targets; both are kept for now.