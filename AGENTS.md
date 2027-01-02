# signalr-client — Workspace Guidelines

`sketch7/signalr-client` publishes `@ssv/signalr-client`, a framework-agnostic RxJS wrapper around
`@microsoft/signalr`: keyed hub connections, typed hub contracts, connection state, query-string data, and
reconnection strategies. It carries no Arcane domain knowledge. Its consumers are mostly the Arcane Angular
apps (`sketch7.arcane.cosmowrench` and `sketch7.arcane.blueprint.client`, where each app's hub client extends
`@arcane/ngx.store`'s `StoreHubClient` and owns the connection) plus the `sketch7/orleans-heroes` sample, from npm or via sibling source linking.

The library lives in `libs/signalr-client` inside an Nx 24 pnpm workspace. The root package is private and
holds tooling only.

## Commands

pnpm `12.29.0`, Node `>=24.15.0` (volta-pinned `24.22.1`). Run everything from the repo root.

```bash
pnpm install --frozen-lockfile

pnpm build                # nx run-many -t build: tsc (TS 7) type-check, then tsdown (+ publint, attw)
pnpm test                 # nx run-many -t test: tsc on specs (type tests), then vitest run
pnpm lint                 # nx run-many -t lint: oxlint, type-aware, --max-warnings 0
pnpm fmt:check            # oxfmt --check . (pnpm fmt to write)

pnpm start                # tsdown --watch in libs/signalr-client
pnpm tdd                  # Vitest UI
```

Single-project equivalents (the Nx project is `signalr-client`):

```bash
pnpm nx build signalr-client --skip-nx-cache
pnpm nx test signalr-client
pnpm nx lint signalr-client

# one spec, from the lib folder
cd libs/signalr-client && pnpm exec vitest run src/lib/hub-connection.stream.spec.ts
```

Run tasks through `nx` with `pnpm` rather than a global CLI. Check `--help` or the Nx docs before guessing a flag.
Before finishing, run the full gate set: `fmt:check`, `lint`, `build`, `test`. A build failure can hide behind
green tests.

### Release and publish

- The lib's `package.json` and `src/lib/version.ts` hold `0.0.0-PLACEHOLDER`. CD stamps the real version
  (`version-replace-glob: "libs/**/{package.json,version.ts}"`) before building. The root `package.json`
  `version` is the release line's base version and is bumped by CD. **Never edit versions by hand.**
- `cd.yml` wraps `sketch7/.github`'s `node-publish.yml`. A push to `main` publishes an `rc` prerelease, then
  `prepare-release` opens or updates the `release/v{base}` PR. Merging that PR into the `v*` branch publishes
  stable, creates the GitHub release, and `bump-main` advances `main`'s base version.
- Publishing runs `nx release publish` from `libs/signalr-client` (`nx-release-publish.packageRoot`). The
  build must run first, because tsdown writes the `exports` that get published.
- `pnpm release --dry-run --tag rc` previews publication locally.
- `ci.yml` runs on PRs into `main`, `v*`, and `*.x`; both workflows ignore `**.md`. Keep the `sketch7/.github` reusable
  workflow pins (`node-libs-v3`, `release-v2`) in sync with the sibling `@ssv` repos when editing them.
- Record per-major breaking changes in `libs/signalr-client/docs/migration-v<N>.md` with before/after snippets.
  Release notes come from [GitHub releases](https://github.com/sketch7/signalr-client/releases); there is no changelog file.

## Architecture

```
libs/signalr-client/
  src/index.ts                    # re-exports ./lib/signalr-client
  src/lib/signalr-client.ts       # the ONLY public surface: explicit named exports
  src/lib/hub-connection.ts       # HubConnection<THub>: state machine, retries, promise calls, on/stream
  src/lib/hub-connection.factory.ts
  src/lib/hub-connection.model.ts # options, ConnectionState, status unions, errorCodes
  src/lib/hub-definition.ts       # HubDef, UntypedHub, name/args/result inference types
  src/lib/reconnection-strategy.ts
  src/lib/version.ts              # stamped by CD
  src/lib/testing/                # @ssv/signalr-client/testing entry (mock-hub.ts only)
  src/lib/testing/hub-connection.util.ts  # spec helper (createSUT); not exported
  src/lib/**/*.spec.ts            # co-located specs
  docs/*.md                       # feature docs linked from README.md
  tsdown.config.ts, project.json, tsconfig{,.lib,.spec}.json, vitest.config.ts
```

- **Public API discipline**: consumers get only what `src/lib/signalr-client.ts` exports, plus the `./testing`
  entry. Add new exports there by name, never with `export *`; types use `export type`. Internal helpers
  (`HubEventName`, `InternalConnectionStatus`, `createSUT`) stay unexported.
- **Package exports are generated.** tsdown (`exports: { devExports: "@ssv/source" }`) rewrites
  `libs/signalr-client/package.json` on every build: `exports` maps each entry to `./src/**.ts` under the
  `@ssv/source` condition and to `./dist/*.js` by default, and `publishConfig.exports` is dist-only. Commit
  the file when the build changes it; don't hand-edit `exports`.
- **ESM-only.** `format: ["esm"]`, `platform: "neutral"`, `target: "es2022"`. `rxjs` and `@microsoft/signalr`
  are peers and never bundled. publint and attw (`esm-only` profile) run in the build and fail it on warnings.
- **TypeScript 6 and 7.** `typescript` is aliased to `@typescript/typescript6`, so tools that load the
  TypeScript API (Nx, tsdown's dts plugin, Vitest, oxfmt) keep the TS 6 API. `@typescript/native` provides
  TS 7.1, so the `tsc` on PATH (used by the build and test targets) is the native compiler; the TS 6 compiler
  is still available as `tsc6`. See [Nx: TypeScript 7](https://nx.dev/docs/kb/typescript-7).
- **Lint config.** Oxlint runs type-aware rules and type-checking (`oxlint-tsgolint`) against the nearest
  `tsconfig.json`. This overlaps the `tsc --noEmit` steps in build and test; both are kept.

## Conventions

- Double quotes, semicolons, tabs, trailing commas, `arrowParens: "avoid"` (oxfmt). Markdown and JSON use
  two spaces.
- No `public` modifier (`explicit-member-accessibility: no-public`); `interface` over `type` for object shapes.
- RxJS operators import from `"rxjs"`, never `"rxjs/operators"`.
- Hub typing is contract-first: `HubConnection<THub extends HubDef = UntypedHub>` with optional `events`,
  `methods`, and `streams` sections. Arguments and results are inferred from handler signatures; don't
  reintroduce result type parameters on `on`/`invoke`/`stream`.
- TSDoc and Markdown follow the `arcane-docs-style` skill: example first, American English, use-when and
  avoid-when bullets, one concern per `docs/*.md`. TypeScript follows `arcane-ts`.

### Tests

- Vitest 5 through the `test` target (`tsc -p tsconfig.spec.json --noEmit && vitest run`); `globals: true`,
  `environment: "node"`.
- `hub-connection.types.spec.ts` holds compile-time type tests (`expectTypeOf`, `@ts-expect-error`) inside
  functions that never run; `tsc` in the test target is what checks them. Add a case there for every typing
  change, including the negative cases.
- Runtime specs use two patterns (consumer apps usually stub `HubConnectionFactory` instead; see `libs/signalr-client/docs/testing.md`):
  - `vi.mock("@microsoft/signalr")` plus `MockSignalRHubConnectionBuilder` for connection lifecycle, retries,
    and server closes (`backend.disconnect(err?)`). The mock implements only `start`, `stop`, and `onclose`.
  - Spies on the real native connection via `configureSignalRHubConnection` for events, `send`, `invoke`, and
    `stream` (`hub-connection.typed.spec.ts`, `hub-connection.stream.spec.ts`).
- Prefer `vi.useFakeTimers()` and `advanceTimersByTimeAsync` over real delays for retry timing.
- Write behavior-named cases (`"should reconnect a wanted hub with fresh data"`). See the
  `arcane-testing-principles` skill.

## Known Pitfalls

### Linking needs the consumer's `@ssv/source` condition and `preserveSymlinks`

Consumers link with `"@ssv/signalr-client": link:../@ssv.signalr-client/libs/signalr-client` under
`overrides` in their `pnpm-workspace.yaml`. The consumer must then:

- set `customConditions: ["@ssv/source"]` in `tsconfig.json` **and** `conditions: ["@ssv/source"]` in the
  Angular build options, because `@angular/build` overwrites tsconfig's value;
- set `preserveSymlinks: true` in both, so the linked source resolves `rxjs` and `@microsoft/signalr` from
  the app.

Registry installs are unaffected: `publishConfig.exports` has no source condition. See the
`ssv-signalr-client` skill and `arcane-ngx-workspace-linking`.

### The library folder must have no `node_modules`

`pnpm-workspace.yaml` sets `nodeLinker: hoisted`, so every dependency lives in the root `node_modules`. A
`libs/signalr-client/node_modules` would shadow the consumer's copies for linked source, giving two RxJS
instances (`instanceof Observable` and operator interop break). Never add dependencies to the lib's
`package.json`; peers belong in `peerDependencies` and tooling in the root.

### TS2411 for typed-hub event index signatures

A `` `${string}Changed` `` index signature in the same object type as a named event fails with TS2411,
because the named handler's payload must also satisfy the index signature's payload. Keep them in separate
object types joined with `&`:

```ts
events: {
  HeroChanged(event: ChangeEnvelope<Hero>): void;
} & {
  [name: `${string}Changed`]: (event: ChangeEnvelope<Entity>) => void;
};
```

### Behavior to keep in mind

- `connect()`, `disconnect()`, `send()`, and `invoke()` return promises and act on call; `on`, `stream`,
  `connectionState$`, and `desiredStatus$` stay Observables. Internal pipelines (reconnects) use the private
  Observable `#connect$()`, never the public promise.
- `connect()` marks its promise handled, so unawaited calls raise no unhandled rejection; `connectAll()` does
  the same for its `Promise.all`. Aborting `connect({ signal })` calls `disconnect()` and rejects with `signal.reason`.
- `HubConnectionFactory.create` copies the options and defaults `transport` to WebSockets on the copy.
- `ConnectionStatus` and `DesiredConnectionStatus` are plain string-literal unions with no runtime value;
  `errorCodes` stays a const object because code throws and compares its values.
- `setData` always rebuilds the connection, even with unchanged data. `connect({ data })` ignores `data` when already
  connecting or connected.
- A stop while connecting runs in the background (SignalR's `stop()` waits for a pending start until the HTTP
  timeout); the next `connect()` builds a fresh native connection. Closes and stream teardown from a replaced native
  connection are ignored. `disconnect()` awaits the native stop only when it was connected.
- `dispose()` is final: `connect()` then rejects and `disconnect()` is a no-op.
- The library logs through the `ILogger` from `options.logger` (`utils/logger.ts`, default `LogLevel.Information`),
  never `console.*` directly. The same logger goes to the builder's `configureLogging`, so SignalR's hub logs use it
  too. `utils/logger.ts` stays because SignalR keeps `ConsoleLogger` and the builder's resolved logger internal.

## In-Repo Skills

Skills live under [.agents/skills/](.agents/skills/) and are auto-discovered by Claude Code, Codex, Copilot,
and most other agents.

Authored here and shipped in the npm package under
[libs/signalr-client/skills/](libs/signalr-client/skills/) (`files` includes `skills`), linked into
`.agents/skills/` for this repo:

- [ssv-signalr-client](libs/signalr-client/skills/ssv-signalr-client/SKILL.md): consuming the library end to end

Consumers get it automatically after install with a `prepare` script:

```json
{ "scripts": { "prepare": "skills sync -y" }, "devDependencies": { "skills": "^1.11.0" } }
```

Or once, from Git: `npx skills add sketch7/signalr-client --skill ssv-signalr-client`.

Installed from elsewhere (managed by the Skills CLI and recorded in `skills-lock.json`; update with
`npx skills update` and never hand-edit the installed copies):

- [arcane-ts](.agents/skills/arcane-ts/SKILL.md): platform TypeScript conventions
- [arcane-testing-principles](.agents/skills/arcane-testing-principles/SKILL.md): what and how to test
- [arcane-docs-style](.agents/skills/arcane-docs-style/SKILL.md): TSDoc, README, and feature-doc style
- [arcane-conventional-commit](.agents/skills/arcane-conventional-commit/SKILL.md): commit and PR title dialect
- [arcane-branch-review](.agents/skills/arcane-branch-review/SKILL.md): final review before merge
- [vitest](.agents/skills/vitest/SKILL.md),
  [typescript-advanced-types](.agents/skills/typescript-advanced-types/SKILL.md)

`vitest` is pinned to a `supabase/supabase` commit (`ref` in `skills-lock.json`) because upstream removed it.

After cloning, run `npx skills install` if your agent needs its own copy. `.claude/skills/` and
`agent/` are derived, machine-local, and gitignored; only `.agents/skills/` and `skills-lock.json` are
committed. oxfmt skips the installed copies.

## Links

- [README](README.md): package index
- [@ssv/signalr-client README](libs/signalr-client/README.md): install and feature overview
- [Feature docs](libs/signalr-client/docs/): typed hubs, connection, streams, testing
- [Migrate to v6](libs/signalr-client/docs/migration-v6.md): 6.0 breaking changes
- [Releases](https://github.com/sketch7/signalr-client/releases): release notes
- [TODO](TODO.md): known bugs and ranked follow-ups