---
name: ssv-signalr-client
description: "Use when consuming @ssv/signalr-client in an app: registering hubs with HubConnectionFactory, declaring a typed HubDef, connecting, listening to events or streams, configuring reconnection or tokens, mocking hubs in Vitest, or linking the library from a sibling checkout."
---

# @ssv/signalr-client

RxJS wrapper around `@microsoft/signalr`. The library owns connection state, query-string data, and reconnection; apps declare a hub contract, consume events and streams as Observables, and await one-shot calls (`connect`, `disconnect`, `send`, `invoke`) as promises. ESM-only, version 6+, peers `@microsoft/signalr >=8.0.0` and `rxjs >=7.8.0`.

Full docs live in `sketch7/signalr-client` under `libs/signalr-client/README.md` and `libs/signalr-client/docs/`. Upgrading from v5: `libs/signalr-client/docs/migration-v6.md`; release notes are on GitHub releases.

## Register connections

Provide one `HubConnectionFactory` per app, create each connection once, then look it up by key.

```ts
// Angular: providers: [HubConnectionFactory] (it has no @Injectable; list the class itself)
const factory = inject(HubConnectionFactory);

factory.create({
  key: "app",
  endpointUri: config.getRealtimeUrl(),
  defaultData: () => ({ locale: localization.locale() }),
  options: { reconnectOnCleanClose: true, accessTokenFactory: () => auth.getToken() },
});

const hub = factory.get<AppHub>("app"); // throws for an unknown key
```

- Create connections in a service constructor or an app initializer, not per component; `create` replaces a connection with the same key without disposing the old one.
- `factory.remove(key)` disposes the connection. A disposed connection never reconnects.
- Without `options.transport`, the factory uses WebSockets (no negotiate fallback). It copies the options; your object is not changed.
- `factory.connectAll()` connects every hub and rejects with the first failure; `disconnectAll()` disconnects them. Both return promises; an unawaited `connectAll()` raises no unhandled rejection.
- Library and SignalR logs go through `options.logger` (an `ILogger` or a `LogLevel`). The default is `LogLevel.Information`: SignalR's Information logs (such as `Using HubProtocol 'json'.`) show and retry logs (`Debug`) are hidden. Use `LogLevel.Warning` to quieten them.

## Declare the hub contract

```ts
interface AppHub {
  events: {
    HeroChanged(event: ChangeEnvelope<Hero>): void;
    Ready(): void;
  } & {
    [name: `${string}Changed`]: (event: ChangeEnvelope<Entity>) => void;
  };
  methods: {
    ChangeGroups(groups: string[]): void;
    GetHero(id: string): Promise<Hero>;
  };
  streams: {
    HeroUpdates(id: string): Hero;
  };
}
```

- `events` → `on`, `methods` → `send`/`invoke`, `streams` → `stream`. Every section is optional; calls against a missing section are type errors.
- Names, arguments, and results are inferred. Don't pass result type arguments (`on<Hero>(...)` is a type error in v6).
- `on` emits only the first parameter; a parameterless handler gives `Observable<void>`.
- `invoke` returns `Promise<T>` whether the method declares `T` or `Promise<T>`; `stream` returns `Observable<T>`.
- Keep named events and a `` `${string}Changed` `` index signature in **separate object types joined with `&`**. In one object type, TS2411 fires because `HeroChanged`'s payload must also satisfy the index signature's payload.
- `factory.get("app")` without a type gives `UntypedHub`: any name, `unknown` results. Prefer a contract.

## Connect, listen, call

```ts
await hub.connect({ data: () => ({ tenant: getTenant() }) });

hub
  .on("HeroChanged")
  .pipe(takeUntilDestroyed())
  .subscribe(e => this.upsert(e.payload));
hub.on(`${entityType}Changed`).subscribe(e => this.patch(e.payload));

await hub.send("ChangeGroups", ["heroes"]); // sent at call time; resolves once sent
this.hero.set(await hub.invoke("GetHero", "1")); // resolves with the result

await hub.disconnect(); // on logout: cancels pending retries
```

- `connect()` starts at once. It resolves once connected (at once if already connected, after the in-flight attempt if one is running). Only `disconnect()` closes the hub.
- With `retry.maximumAttempts` set, `connect()` rejects with `Error("error.retry-limits-reached")` once start retries run out. Await it and handle the rejection where the caller must know; an unawaited call never raises an unhandled rejection.
- `connect({ signal })` takes an `AbortSignal`: aborting before it settles acts like `disconnect()` and rejects with `signal.reason` (`AbortSignal.timeout(ms)` gives a `TimeoutError`). The hub is shared, so one caller's abort disconnects it for every caller. A `disconnect()` during a connect resolves the connect without connecting.
- `connect()` after `dispose()` rejects.
- In RxJS pipelines, `switchMap`/`concatMap` take the promises directly; where an Observable is required, use `defer(() => hub.connect({ data }))`, e.g. a `StoreHubClient.connect$()` implementation.
- The data function runs on every reconnect and merges over `defaultData` into the query string. Use it for non-secret values and read them inside it; pass tokens with `options.accessTokenFactory`. Values are URL-encoded for you; don't encode them yourself. `data` is ignored when the hub is already connecting or connected; use `setData`.
- `setData(fn)` rebuilds the connection and reconnects only if it was connected. Each call rebuilds, even with unchanged data.
- `on` and `stream` wait for `connected` and resubscribe after reconnects, so subscribe any time. `send` and `invoke` call the hub at once and reject while disconnected. Await `connect()` first, or gate them on `connectionState$`.
- Observe `connectionState$` (`status`, `reason`, `data`). `status` is a string union; compare with `"connected"` (`ConnectionStatus` is a type, not a value). Check `reason` to narrow `data`: `"reconnecting"` carries `{ retryCount, maximumAttempts, nextRetryMs }`, `"error"` carries `{ name, message }`, and `errorCodes.retryLimitsReached` means retries are exhausted. `desiredStatus$` tells requested closes from unrequested ones.

## Streams

```ts
const sub = hub.stream("HeroUpdates", id).subscribe(hero => this.hero.set(hero));
sub.unsubscribe(); // disposes the native stream; sends StreamUnsubscribe(name, ...args) while connected
```

- Each subscription opens its own server stream; share it with `share()` if several consumers need it.
- Stream errors are swallowed and the stream reopens once connected; server completion completes it.

## Reconnection and timeouts

```ts
options: {
  reconnectOnCleanClose: true, // ASP.NET CloseOnAuthenticationExpiration = true
  accessTokenFactory: () => auth.getToken(),
  retry: {
    backOffStrategy: { delayRetriesMs: 1000, maxDelayRetriesMs: 30000 },
    maximumAttempts: 10, // unset = unlimited
    autoReconnectRecoverInterval: 900000, // resume after exhaustion; default 15 min
  },
},
configureSignalRHubConnection: native => {
  native.serverTimeoutInMilliseconds = 60000;
  native.keepAliveIntervalInMilliseconds = 15000;
},
```

- Error closes always reconnect while the app wants the hub connected; clean closes only with `reconnectOnCleanClose`.
- Strategy precedence: `customStrategy` > `randomBackOffStrategy` > `backOffStrategy` > `randomStrategy` > default random back-off (3–15 s).
- Never enable SignalR's `withAutomaticReconnect` or stateful reconnect alongside it.

## Test with Vitest

In app code, stub `HubConnectionFactory` through DI and assert on what the code passes to it. This is how the Arcane apps test their hub clients:

```ts
const connection = {
  connectionState$: NEVER,
  connect: vi.fn((_options?: ConnectOptions) => Promise.resolve()),
  disconnect: vi.fn(() => Promise.resolve()),
};
const hubFactory = { create: vi.fn(), get: () => connection };
TestBed.configureTestingModule({
  providers: [AppHubClient, { provide: HubConnectionFactory, useValue: hubFactory }],
});

expect(hubFactory.create.mock.lastCall![0].options.reconnectOnCleanClose).toBe(true);
expect(connection.connect.mock.lastCall![0]!.data!().tenant).toBe("acme"); // data runs per attempt
```

To test a real `HubConnection` you construct yourself, spy on the native connection through `configureSignalRHubConnection`. This covers events, `send`, `invoke`, and `stream`:

```ts
const handlers = new Map<string, (...args: unknown[]) => void>();
const hub = new HubConnection<AppHub>({
  key: "app",
  endpointUri: "http://localhost/app", // absolute in Node
  configureSignalRHubConnection: native => {
    vi.spyOn(native, "start").mockResolvedValue();
    vi.spyOn(native, "stop").mockResolvedValue();
    vi.spyOn(native, "on").mockImplementation((name, handler) => void handlers.set(name, handler));
    vi.spyOn(native, "off").mockImplementation(name => void handlers.delete(name));
    vi.spyOn(native, "invoke").mockResolvedValue({ id: "1", name: "Rexxar" });
  },
});
await hub.connect();
handlers.get("HeroChanged")!({ payload: { id: "1", name: "Rexxar" } });
```

`@ssv/signalr-client/testing` exports `MockSignalRHubConnectionBuilder` for the library's own lifecycle specs: it needs `vi.mock("@microsoft/signalr")` to reach the library's import, and its connection implements only `start`, `stop`, and `onclose`. Prefer the two patterns above in apps. See `libs/signalr-client/docs/testing.md` in `sketch7/signalr-client` for details.

## Link a local checkout

To run an app against unpublished library changes, link the package source from a sibling checkout of `sketch7/signalr-client`:

```yaml
# app pnpm-workspace.yaml
overrides:
  "@ssv/signalr-client": link:../@ssv.signalr-client/libs/signalr-client
```

- The app must resolve the `@ssv/source` export condition: `customConditions: ["@ssv/source"]` in `tsconfig.json` **and** `conditions: ["@ssv/source"]` in the Angular build options (the builder overwrites tsconfig's value).
- Set `preserveSymlinks: true` in both, so the linked source resolves `rxjs` and `@microsoft/signalr` from the app.
- The library folder must have no `node_modules` of its own, or the app gets a second RxJS. The library repo hoists its dependencies to the root for this reason.
- Registry installs ignore the condition: the published manifest exports only `dist`.

See `arcane-ngx-workspace-linking` for the full Arcane linking setup.

## Common mistakes

- Expecting a component's `ngOnDestroy` to close the hub; only `disconnect()` (or an aborted `connect` signal) does.
- Calling `invoke` right after `connect()` without awaiting it.
- Still calling `.subscribe()` on `connect`/`disconnect`/`send`/`invoke` (v5 Observables); they return promises in v6.
- Passing the data factory positionally (`connect(() => data)`); v6 takes `connect({ data })`.
- Declaring the v5 flat contract (`interface AppHub { HeroChanged: string }`) or passing `on<T>()` result generics; migrate to `events`/`methods`/`streams`.
- Mixing named events and a template-literal index signature in one object type (TS2411).
- Putting tokens in `defaultData`/`connect` data instead of `options.accessTokenFactory`, or capturing values instead of reading them on each call.
- Encoding query-string data yourself; the library encodes it, so it gets encoded twice.
- Using the mock builder for `on`/`invoke` tests; it has no handlers. Stub the factory or spy on the native connection.
- Awaiting `connect()` without handling its rejection while `retry.maximumAttempts` is set (it rejects with `error.retry-limits-reached`), or with an abort `signal` (it rejects with `signal.reason`).