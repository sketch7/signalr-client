# Migrate to v6

Release notes for each version are on [GitHub releases](https://github.com/sketch7/signalr-client/releases). This page lists the 6.0 breaking changes, most impactful first.

## Checklist

- [ ] Replace `.subscribe()` on `connect`, `disconnect`, `send`, and `invoke` with `await`, or wrap them in `defer()`.
- [ ] Move hub interfaces to the `events` / `methods` / `streams` contract and drop `on<T>` / `invoke<T>` / `stream<T>` generics.
- [ ] Change `connect(() => data)` to `connect({ data: () => data })`.
- [ ] Import from `@ssv/signalr-client` (ESM only) with `@microsoft/signalr >=8.0.0` and `rxjs >=7.8.0`.
- [ ] Replace `ConnectionStatus.x` and `DesiredConnectionStatus.x` values with string literals such as `"connected"`.
- [ ] Remove workarounds that connected each hub after `factory.connectAll()`.
- [ ] Check `state.reason` before reading `state.data`.
- [ ] Set `options.logger` if the default `Information` logs are too noisy.
- [ ] Stop encoding query-string data yourself.
- [ ] Compare `connectionId` with `undefined`, not `null`.

## Promise-based calls

`connect`, `disconnect`, `send`, and `invoke` return promises instead of Observables. They act at call time, so `.subscribe()` no longer compiles.

```ts
// Before
hub.connect().subscribe({ error: err => showOffline(err) });
hub.send("ChangeGroups", ["heroes"]).subscribe();
hub.invoke("GetHero", "1").subscribe(hero => this.hero.set(hero));
hub.disconnect().subscribe();

// After
await hub.connect().catch(err => showOffline(err));
await hub.send("ChangeGroups", ["heroes"]);
this.hero.set(await hub.invoke("GetHero", "1"));
await hub.disconnect();
```

- `connect()` resolves once connected: at once when already connected, and after the in-flight attempt when one is running.
- With `retry.maximumAttempts` set, it rejects with `Error(errorCodes.retryLimitsReached)` when start retries run out. A call you don't await raises no unhandled rejection.
- A `disconnect()` during a connect resolves that connect without connecting.
- `connect()` after `dispose()` rejects.
- `send` and `invoke` return SignalR's own promises. `on`, `stream`, `connectionState$`, and `desiredStatus$` stay Observables.

`switchMap`, `concatMap`, and `mergeMap` accept the promises directly. Where an Observable is required, such as `@arcane/ngx.store`'s `StoreHubClient.connect$()`, wrap the call in `defer`:

```ts
// Before
connect$(): Observable<void> {
  return this.connection.connect(() => ({ tenant: this.tenant() }));
}

// After
connect$(): Observable<void> {
  return defer(() => this.connection.connect({ data: () => ({ tenant: this.tenant() }) }));
}
```

Unsubscribing from a `defer()`'d connect no longer cancels it; pass an `AbortSignal` instead.

## Hub contract

Flat hub names and result generics are replaced by one contract with optional `events`, `methods`, and `streams` sections. Arguments and results are inferred.

```ts
// Before
interface HeroHub {
  HeroChanged: string;
  GetHero: string;
  HeroUpdates: string;
}
const hub = factory.get<HeroHub>("hero");
hub.on<Hero>("HeroChanged");
hub.invoke<Hero>("GetHero", "1");
hub.stream<Hero>("HeroUpdates", "1");

// After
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

- `HubConnection<THub>` and `factory.get<THub>()` require `THub extends HubDef`; replace `HubConnection<unknown>` with `HubConnection`.
- Omitted sections give `unknown` results. The internal `StreamUnsubscribe` is no longer a public method name.

## Connect options

`connect(data)` becomes `connect({ data, signal })`. `data` still sets the query-string data like `setData`, and is ignored when the hub is already connecting or connected.

```ts
// Before
hub.connect(() => ({ tenant: getTenant() }));

// After
hub.connect({ data: () => ({ tenant: getTenant() }) });
await hub.connect({ signal: AbortSignal.timeout(10_000) }); // new: cancel a connect
```

Pass tokens with `options.accessTokenFactory`, not query-string data.

## ESM only

- The package is ESM only. Import from `@ssv/signalr-client` or `@ssv/signalr-client/testing`, not CommonJS files or deep paths.
- Peers are `@microsoft/signalr >=8.0.0` and `rxjs >=7.8.0`.

## Status types

`ConnectionStatus` and `DesiredConnectionStatus` were enums and are now plain string-literal types with no runtime value.

```ts
// Before
if (state.status === ConnectionStatus.connected) {
}

// After
if (state.status === "connected") {
}
```

Import them with `import type`.

## connectAll

`factory.connectAll()` now connects and returns `Promise<void>`. In v5 it only set the desired status. It rejects with the first failure, and an unawaited call raises no unhandled rejection. `disconnectAll()` returns `Promise<void>` too.

```ts
// Before
factory.connectAll(); // nothing connected
factory.get("hero").connect().subscribe();

// After
await factory.connectAll(); // every hub connected
```

## Connection state

`ConnectionState` is a union keyed by `reason`, so `data` narrows instead of being `unknown`. `reason` is `ConnectionStateReason` (`"error" | "reconnecting" | "error.retry-limits-reached"`), and `errorCodes` is `as const`.

```ts
// Before
const { retryCount } = state.data as { retryCount: number };

// After
if (state.reason === "reconnecting") {
  state.data.retryCount; // number
}
```

## Logging

The library logs through `options.logger` instead of `console.*`, and SignalR's own hub logs now use the same logger. An `ILogger` is used as is; a `LogLevel` logs to the console from that level. Without one, the level is `LogLevel.Information`, so SignalR's hub-level Information logs, such as `Using HubProtocol 'json'.` on each connect, now appear (its transport logs already did). Retry messages are `Debug`.

```ts
factory.create({ key: "hero", endpointUri: "/hero", options: { logger: LogLevel.Warning } }); // quieter
factory.create({ key: "hero", endpointUri: "/hero", options: { logger: LogLevel.Debug } }); // show retries
factory.create({ key: "hero", endpointUri: "/hero", options: { logger: appLogger } }); // any ILogger
```

## Query-string encoding

Data is encoded with `URLSearchParams` (a space becomes `+`), and appended with `&` when `endpointUri` already has a query string.

```ts
// Before
hub.connect(() => ({ tenant: encodeURIComponent(tenant) }));
factory.create({ key: "hero", endpointUri: "/hero?region=euw" }); // "/hero?region=euw?tenant=..."

// After
hub.connect({ data: () => ({ tenant }) }); // encoded by the library
factory.create({ key: "hero", endpointUri: "/hero?region=euw" }); // "/hero?region=euw&tenant=..."
```

## Smaller changes

- A hand-written `HubConnectionBuilder` mock needs a `configureLogging()` method that returns the builder; `MockSignalRHubConnectionBuilder` from `@ssv/signalr-client/testing` has one.
- `connectionId` is `string | undefined`; it is `undefined` instead of `null` when there is no ID, including before connect.
- `factory.create()` copies your options and sets `transport: HttpTransportType.WebSockets` on the copy when unset, so your object no longer gains `transport`. `new HubConnection(options)` and `setData` don't change your object either.
- `disconnect()` resolves once SignalR has stopped when the hub was connected. A hub still starting stops in the background, and the next `connect()` uses a fresh SignalR connection.