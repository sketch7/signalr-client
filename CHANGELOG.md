# Changelog

## 6.0.0

### Breaking changes

- `connectionId` now returns `string | undefined`, using `undefined` instead of `null` when no connection ID is available, including before connect.
- Publish ESM only; use the main package or `@ssv/signalr-client/testing` exports instead of CommonJS files or legacy deep imports.
- Require RxJS >=7.8.0 and @microsoft/signalr >=8.0.0.

- Replace flat hub names and explicit `on<TResult>` / `invoke<TResult>` / `stream<TResult>` generics with a single hub contract containing optional `events`, `methods`, and `streams` sections. Arguments and results are inferred; omitted hub types use `unknown` results. `HubConnection<THub>` and `factory.get<THub>()` now require `THub extends HubDef`; replace `HubConnection<unknown>` with `HubConnection`. Internal `StreamUnsubscribe` is no longer added to public method names.

Before:

```ts
interface HeroHub {
  HeroChanged: string;
  GetHero: string;
  HeroUpdates: string;
}
const hub = factory.get<HeroHub>("hero");
hub.on<Hero>("HeroChanged");
hub.invoke<Hero>("GetHero", "1");
hub.stream<Hero>("HeroUpdates", "1");
```

After:

```ts
interface HeroHub {
  events: { HeroChanged(hero: Hero): void };
  methods: { GetHero(id: string): Promise<Hero> };
  streams: { HeroUpdates(id: string): Hero };
}
const hub = factory.get<HeroHub>("hero");
hub.on("HeroChanged"); // Observable<Hero>; only the first event argument is forwarded
hub.invoke("GetHero", "1"); // Promise<Hero>
hub.stream("HeroUpdates", "1"); // Observable<Hero>
```

- `connect`, `disconnect`, `send`, and `invoke` return promises instead of Observables. They act at call time, so `.subscribe()` no longer compiles; use `await` or `.then()`. `connect()` resolves once connected (at once when already connected, after the in-flight attempt when one is running) and rejects with `Error(errorCodes.retryLimitsReached)` when start retries run out; an unawaited call raises no unhandled rejection. A `disconnect()` during a connect resolves that connect without connecting. `send` and `invoke` return SignalR's own promises. `on`, `stream`, `connectionState$`, and `desiredStatus$` stay Observables.

Before:

```ts
hub.connect().subscribe({ error: err => showOffline(err) });
hub.send("ChangeGroups", ["heroes"]).subscribe();
hub.invoke("GetHero", "1").subscribe(hero => this.hero.set(hero));
hub.disconnect().subscribe();
```

After:

```ts
await hub.connect().catch(err => showOffline(err));
await hub.send("ChangeGroups", ["heroes"]);
this.hero.set(await hub.invoke("GetHero", "1"));
await hub.disconnect();
```

In RxJS pipelines, `switchMap`, `concatMap`, and `mergeMap` accept the promises directly. Where an Observable is required, such as `@arcane/ngx.store`'s `StoreHubClient.connect$()`, wrap the call in `defer`:

```ts
// Before
connect$(): Observable<void> {
  return this.connection.connect(() => ({ token: this.auth.token() }));
}

// After
connect$(): Observable<void> {
  return defer(() => this.connection.connect({ data: () => ({ token: this.auth.token() }) }));
}
```

- `connect(data)` becomes `connect({ data, signal })`. `data` keeps its meaning: it sets the query-string data like `setData`.

Before:

```ts
hub.connect(() => ({ token: getAccessToken() }));
```

After:

```ts
hub.connect({ data: () => ({ token: getAccessToken() }) });
```

- `ConnectionState` is a union keyed by `reason`, so `state.data` narrows instead of being `unknown`. `reason` is typed as `ConnectionStateReason` (`"error" | "reconnecting" | "error.retry-limits-reached"`), and `errorCodes` is `as const`. Code that wrote other reasons, or read `data` without checking `reason`, no longer compiles.

Before:

```ts
const { retryCount } = state.data as { retryCount: number };
```

After:

```ts
if (state.reason === "reconnecting") {
  state.data.retryCount; // number
}
```

- Library logs go through the `ILogger` that SignalR reads from `options.logger` instead of `console.*`. An `ILogger` is used as is, a `LogLevel` logs to the console from that level, and no value means `LogLevel.Information`, SignalR's own default. Messages are single strings now, and the retry message is `Debug`, so it is hidden by default.

Before:

```ts
factory.create({ key: "hero", endpointUri: "/hero" }); // retries logged with console.debug
```

After:

```ts
factory.create({ key: "hero", endpointUri: "/hero", options: { logger: LogLevel.Debug } }); // show retries
factory.create({ key: "hero", endpointUri: "/hero", options: { logger: appLogger } }); // any ILogger
```

- Query-string data is encoded with `URLSearchParams`, and it is appended with `&` when `endpointUri` already has a query string. Stop encoding values yourself, or they are encoded twice. Spaces become `+`.

Before:

```ts
hub.connect({ data: () => ({ token: encodeURIComponent(token) }) }); // "/hero?token=..." built by hand
factory.create({ key: "hero", endpointUri: "/hero?region=euw" }); // "/hero?region=euw?token=..."
```

After:

```ts
hub.connect({ data: () => ({ token }) }); // encoded by the library
factory.create({ key: "hero", endpointUri: "/hero?region=euw" }); // "/hero?region=euw&token=..."
```

- `factory.create()` no longer mutates the options you pass. It copies them and sets `transport: HttpTransportType.WebSockets` on the copy when unset, so `transport` no longer appears on your object.

Before:

```ts
factory.create(heroOptions);
heroOptions.options?.transport; // HttpTransportType.WebSockets
```

After:

```ts
factory.create(heroOptions);
heroOptions.options?.transport; // unchanged, e.g. undefined
```

- `factory.connectAll()` now opens the connections and returns `Promise<void>`. It used to call `connect()` without subscribing, so it only set the desired status. It resolves once every hub is connected and rejects with the first failure; an unawaited call raises no unhandled rejection, and failures also show in each hub's `connectionState`. `disconnectAll()` returns `Promise<void>` too. Remove any workaround that connected each hub after `connectAll()`.

Before:

```ts
factory.connectAll(); // nothing connected
factory.get("hero").connect().subscribe();
```

After:

```ts
await factory.connectAll(); // every hub connected
```

### Features

- Add opt-in reconnection after clean server closes.
- Cancel a connect with an `AbortSignal`: `connect({ signal })`. Aborting before it settles acts like `disconnect()` (retries stop, a partial connection is stopped, no reconnect follows) and rejects with `signal.reason`, so `AbortSignal.timeout(ms)` rejects with a `TimeoutError`. An already-aborted signal rejects without connecting.

```ts
await hub.connect({ signal: AbortSignal.timeout(10_000) });
```

- Expose the desired status read-only (`desiredStatus`, `desiredStatus$`).
- Export `ConnectionStateReason` and `ConnectOptions`.
- `ConnectionStatus` and `DesiredConnectionStatus` are const objects with same-name string-literal union types instead of enums, so plain strings such as `"connected"` are accepted alongside `ConnectionStatus.connected`. Members can no longer be used as types: write `"connected"` instead of the type `ConnectionStatus.connected`.

### Fixes

- Fix retry-budget resets and recovery after failed starts following clean or error closes.
- Dispose native SignalR streaming subscriptions when their RxJS subscriptions unsubscribe, preserving the existing server unsubscribe command.

### Tooling

- Migrate Nx to 24.1.1 and replace Rollup with a type-checked tsdown build.
- Upgrade Vitest to 5; replace ESLint and Prettier with oxlint and oxfmt.
- Provide source exports for workspace links and validate that registry manifests contain built exports only.
- Keep TypeScript on 6.0.3 because Nx 24 cannot load TypeScript 7's compiler API.

## [5.1.0](https://github.com/sketch7/signalr-client/compare/5.0.1...5.1.0) (2025-01-24)

### Features

- **hub connection:**
  - throttle reconnect on disconnect and stop trying after max attempts
  - add `autoReconnectRecoverIntervalMS` to reset max attempts after a duration
- **deps:** up `@microsoft/signalr` `>=7.0.0`

### Refactor

- **hub connection:** convert `on` + `stream` `retryWhen` (deprecated) to `retry`

## [5.0.1](https://github.com/sketch7/signalr-client/compare/5.0.0...5.0.1) (2024-09-11)

### Refactor

- **hub connection:** convert `openConnection` `retryWhen` (deprecated) to `retry`

## [5.0.0](https://github.com/sketch7/signalr-client/compare/4.1.0...5.0.0) (2023-09-08)

### Features

- **hub connection:** expose `HubConnection.connectionId`
- **deps:** export `DesiredConnectionStatus`

### Bug Fixes

- **hub connection:** concurrent `connect()` remain in invalid state causing connecting/disconnecting

### BREAKING CHANGES

- **deps:** changed `@microsoft/signalr: ^7.0.0` as `peerDependency`
- **build:** output as `esm` and `cjs`

## [4.1.0](https://github.com/sketch7/signalr-client/compare/4.0.0...4.1.0) (2022-11-24)

### Features

- **deps:** update `@microsoft/signalr: ^7.0.0`

## [4.0.0](https://github.com/sketch7/signalr-client/compare/3.1.0...4.0.0) (2022-11-24)

### Features

- **deps:** update `@microsoft/signalr: ^6.0.11`

### BREAKING CHANGES

- **angular:** **KNOWN ISSUE**: usage directly with angular when listening to changes seems to require zone now (usage with state works fine, and its suggested)

```ts
this.connection
  .on<Hero>("HeroChanged")
  .pipe(
    // ... change ui
    // tap(() => this.cdr.markForCheck()), // used to work
    tap(() => this.ngZone.run(() => this.cdr.markForCheck())), // with @microsoft/signalr 6.x is not working without zone
  )
  .subscribe();
```

## [3.1.0](https://github.com/sketch7/signalr-client/compare/3.0.0...3.1.0) (2022-11-22)

### Features

- **hub connection:** ability to configure microsoft `HubConnection` directly via `configureSignalRHubConnection`

### Bug Fixes

- **hub connection:** correctly close the websocket connection when `disconnect` is called right after `connect`
- **hub connection:** `connectionState$` `connecting` will also be set when connecting not only when reconnecting

## [3.0.0](https://github.com/sketch7/signalr-client/compare/2.0.0...3.0.0) (2021-04-30)

### Features

- **signalr:** update from `@microsoft/signalr v3.0.0` to `@microsoft/signalr v5.0.5`
- **deps:** add dependency on `tslib: ^2.1.0`

### Refactor

- **lint:** fix all lint errors
- **all:** remove rxjs deprecations

### Chore

- **deps:** update all dev dependencies
- **ci:** update node version
- **lint:** migrate from tslint to eslint

## [2.0.0](https://github.com/sketch7/signalr-client/compare/1.1.2...2.0.0) (2019-10-22)

### Features

- **deps:** update from `@aspnet/signalr 1.1.4` to `@microsoft/signalr 3.0.0` (new package)

## [1.1.2](https://github.com/sketch7/signalr-client/compare/1.1.1...1.1.2) (2019-10-22)

### Bug Fixes

- **build:** fix rel build to be correctly as `rel`

## [1.1.1](https://github.com/sketch7/signalr-client/compare/1.1.0...1.1.1) (2019-06-11)

### Chore

_No new fixes/features in this release_

- **deps:** update dev dependencies
- **ci:** update node version

## [1.1.0](https://github.com/sketch7/signalr-client/compare/1.0.0...1.1.0) (2019-03-06)

### Features

- **hub connection:** connect now will throw error after being exhausted
- **hub connection:** add `dispose` which will complete all subscriptions
- **hub connection:** when retry limit reached now throws error

### Bug Fixes

- **hub connection:** when connecting and fails, during retring if `disconnect` is triggered was being ignored and will keep connecting

## [1.0.1](https://github.com/sketch7/signalr-client/compare/1.0.0...1.0.1) (2019-02-05)

### Bug Fixes

- **build:** revert build output - no features were added

## [1.0.0](https://github.com/sketch7/signalr-client/compare/0.8.1...1.0.0) (2019-01-24)

### Features

- **build:** change build output - no features were added
- **deps:** Update ASPNET SignalR version from `~1.0.0` to `~1.1.0`

## [0.8.1](https://github.com/sketch7/signalr-client/compare/0.8.0...0.8.1) (2018-10-26)

### Chore

- **build:** update CI and build tasks
- **all:** cleanup and update changes breaking changes
- **deps:** update all dependencies

## [0.8.0](https://github.com/sketch7/signalr-client/compare/0.7.1...0.8.0) (2018-06-08)

### Code Refactoring

- **hub connection:** rework `data` now requires to pass a function to refresh data upon every connect. ([f1566d9](https://github.com/sketch7/signalr-client/commit/f1566d9))

### BREAKING CHANGES

- **hub connection:** `connect` method now accepts `function` which returns `Dictionary<string>` instead `Dictionary<string>`
- **hub connection:** `setData` method now accepts `function` which returns `Dictionary<string>` instead `Dictionary<string>`
- **hub connection:** `clearData` method has been removed.

## [0.7.1](https://github.com/sketch7/signalr-client/compare/0.7.0...0.7.1) (2018-06-05)

### Bug Fixes

- **hub connection:** expose signalr connection protocol ([63c2993](https://github.com/sketch7/signalr-client/commit/63c2993))

## [0.7.0](https://github.com/sketch7/signalr-client/compare/0.6.0...0.7.0) (2018-05-31)

### Features

- **packages:** upgrade signalr from `1.0.0-rc1-update1` to `1.0.0` ([de1a927](https://github.com/sketch7/signalr-client/commit/de1a927))

## [0.6.0](https://github.com/sketch7/signalr-client/compare/0.5.0...0.6.0) (2018-05-23)

### Features

- **packages:** upgrade rxjs from `5.5.0` to `6.2.0` ([61db6fc](https://github.com/sketch7/signalr-client/commit/61db6fc))

## [0.5.0](https://github.com/sketch7/signalr-client/compare/0.4.3...0.5.0) (2018-05-11)

### Features

- **signalr:** upgrade from `^1.0.0-alpha2-final` to `1.0.0-rc1-update1` ([2838c0b](https://github.com/sketch7/signalr-client/commit/2838c0b))

## [0.4.3](https://github.com/sketch7/signalr-client/compare/0.4.2...0.4.3) (2018-01-03)

### Bug Fixes

- **references:** switched `rxjs` reference from `dependencies` to `peerDependencies` ([ccaa7cf](https://github.com/sketch7/signalr-client/commit/ccaa7cf))

## [0.4.2](https://github.com/sketch7/signalr-client/compare/0.4.1...0.4.2) (2017-12-16)

### Bug Fixes

- **hub connection:** disconnects only when the connection status is set to `Connected` ([84cde61](https://github.com/sketch7/signalr-client/commit/84cde61))

### Features

- **hub connection:** `connect` has an optional parameter to `setData` before it connects ([99a6b8e](https://github.com/sketch7/signalr-client/commit/99a6b8e))
- **hub connection:** `clearData` has an optional parameter remove by keys or it will remove all ([99a6b8e](https://github.com/sketch7/signalr-client/commit/99a6b8e))

## [0.4.1](https://github.com/sketch7/signalr-client/compare/0.4.0...0.4.1) (2017-12-10)

### Code Refactoring

- **hub connection:**: now `on` and `stream` share same process to activate stream with retries

## [0.4.0](https://github.com/sketch7/signalr-client/compare/0.3.8...0.4.0) (2017-12-08)

### Code Refactoring

- **hub connection:** rework connection status + spit into two states. ([37aece7](https://github.com/sketch7/signalr-client/commit/37aece7))
- **hub connection:** rework internal flow

### BREAKING CHANGES

- **hub connection:** ConnectionStatus `ready` has been renamed to `connecting`

### Bug Fixes

- **hub connection:** fix `stream` dipose

## [0.3.8](https://github.com/sketch7/signalr-client/compare/0.3.7...0.3.8) (2017-12-08)

### Chore

- **packages:** cleaned up dependencies

## [0.3.7](https://github.com/sketch7/signalr-client/compare/0.3.6...0.3.7) (2017-12-08)

### Bug Fixes

- **reconnection strategy:** fix calculation in `randomBackOffStrategyDelay` ([3d58a12](https://github.com/sketch7/signalr-client/commit/3d58a12))

## [0.3.6](https://github.com/sketch7/signalr-client/compare/0.3.5...0.3.6) (2017-12-07)

### Features

- **hub connection:** auto re-subscriptions after getting disconnected and re-connected ([94102ae](https://github.com/sketch7/signalr-client/commit/94102ae))

## [0.3.5](https://github.com/sketch7/signalr-client/compare/0.3.4...0.3.5) (2017-12-06)

### Bug Fixes

- **package:** rxjs reference now uses `caret` instead `tilde` ([0b03f63](https://github.com/sketch7/signalr-client/commit/0b03f63))

## [0.3.4](https://github.com/sketch7/signalr-client/compare/0.3.3...0.3.4) (2017-12-05)

### Bug Fixes

- **hub connection:** reconnection now triggers after server fails ([b8e369c](https://github.com/sketch7/signalr-client/commit/b8e369c))

## [0.3.3](https://github.com/sketch7/signalr-client/compare/0.3.2...0.3.3) (2017-12-05)

### Features

- **reconnection strategy:** add `randomBackOffStrategy` ([3bd046c](https://github.com/sketch7/signalr-client/commit/3bd046c))

## [0.3.2](https://github.com/sketch7/signalr-client/compare/0.3.1...0.3.2) (2017-12-04)

### Features

- **hub connection:** implemented reconnection strategies ([12cd84d](https://github.com/sketch7/signalr-client/commit/12cd84d))

## [0.3.1](https://github.com/sketch7/signalr-client/compare/0.3.0...0.3.1) (2017-12-02)

### Features

- **HubConnectionFactory:** implemented `connectAll` ([3a1d7f1](https://github.com/sketch7/signalr-client/commit/3a1d7f1))

### Documentation

- **readme:** update features, usages, angular adapter.
- **api:** add api documentation.
- **contribution:** add development guidelines.

# [0.3.0](https://github.com/sketch7/signalr-client/compare/0.2.0...0.3.0) (2017-12-02)

### Features

- **hub connection:** allow to `send` or `clear` extra data with connection ([6c5fea5](https://github.com/sketch7/signalr-client/commit/6c5fea5))

### Bug Fixes

- **hub connection:** fix `connect` & `disconnect` to validate connect state accordingly.

## [0.2.0](https://github.com/sketch7/signalr-client/compare/0.1.3...0.2.0) (2017-11-26)

### Bug Fixes

- **hub connection:** fix import namespace ([ce72b66](https://github.com/sketch7/signalr-client/commit/ce72b66))

### Features

- **hub connection:** implemented `HubConnection` basic features ([1e49510](https://github.com/sketch7/signalr-client/commit/1e49510))
- **hub connection factory:** implemented `HubConnectionFactory` basic features ([ad7c7b7](https://github.com/sketch7/signalr-client/commit/ad7c7b7))

## 0.1.1 (2017-11-26)

initial release