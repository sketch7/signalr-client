# Connection

```ts
const hub = factory.get<HeroHub>("hero");

hub.connectionState$.subscribe(state => console.log(state.status, state.reason));
hub.connect(() => ({ token: getAccessToken() })).subscribe(() => console.log("connected"));

// later, e.g. on logout
hub.disconnect().subscribe();
```

## Connect and disconnect

- `connect()` is lazy: subscribe to it to open the connection. It emits once connected, and emits at once with a warning when already connecting or connected.
- Unsubscribing from `connect()` does not close the connection; call `disconnect()`.
- With `retry.maximumAttempts` set, `connect()` errors with `error.retry-limits-reached` when start retries run out. Pass an error handler, or the error goes unhandled.
- `disconnect()` cancels pending retries and emits once the connection is no longer connected.
- `factory.remove(key)` and `hub.dispose()` disconnect and complete the connection's observables; a disposed connection cannot reconnect.
- `on` and `stream` wait for `connected` and resubscribe after a reconnect, so subscribe to them in any order.
- `send` and `invoke` are lazy too: nothing reaches the server until you subscribe, and each subscription calls the hub again. They error while disconnected.
- `factory.connectAll()` connects every hub; `factory.disconnectAll()` disconnects them. Neither returns anything: watch each hub's `connectionState$`.

## Connection state

```ts
hub.connectionState$.subscribe(state => {
  if (state.reason === "reconnecting") {
    showRetryIn(state.data.nextRetryMs); // data narrows by reason
  } else if (state.reason === errorCodes.retryLimitsReached) {
    showOfflineBanner();
  }
});
```

- `status`: `"disconnected"`, `"connecting"`, or `"connected"`; `hub.connectionState` reads the current value. `ConnectionStatus.connected` and the plain string are interchangeable.
- `reason: "reconnecting"` on `connecting` carries `{ retryCount, maximumAttempts, nextRetryMs }`.
- `reason: "error"` on `disconnected` carries `{ name, message }` of the close error.
- `reason: errorCodes.retryLimitsReached` (`"error.retry-limits-reached"`) means retries are exhausted; it carries no data.
- A clean close emits `{ status: "disconnected" }` with no reason.
- `ConnectionStateReason` is the union of reasons.

`desiredStatus` / `desiredStatus$` report what the app asked for: `connected` after `connect()`, `disconnected` after `disconnect()`. A `disconnected` state while `desiredStatus` is `connected` was not requested.

```ts
const unexpected = hub.connectionState.status === "disconnected" && hub.desiredStatus === "connected";
```

## Query-string data

```ts
factory.create({
  key: "hero",
  endpointUri: "/hero",
  defaultData: () => ({ locale: getLocale() }),
});

hub.connect(() => ({ token: getAccessToken() })).subscribe();
hub.setData(() => ({ token: getAccessToken(), tenant: "acme" }));
```

- `defaultData` and the data passed to `connect` or `setData` merge into the query string; later keys win.
- Values are encoded for you (`URLSearchParams`, so a space becomes `+`); don't encode them yourself. An `endpointUri` that already has a query string gets the data appended with `&`.
- The functions run again on every reconnect, so return the current token rather than a captured one.
- `setData` rebuilds the connection and reconnects only if it was connected. Each call rebuilds, even with unchanged data.

## Connection options

```ts
factory.create({
  key: "hero",
  endpointUri: "/hero",
  options: { accessTokenFactory: () => getAccessToken(), transport: HttpTransportType.WebSockets },
  protocol: new MessagePackHubProtocol(),
  configureSignalRHubConnection: hub => {
    hub.serverTimeoutInMilliseconds = 60000;
    hub.keepAliveIntervalInMilliseconds = 15000;
  },
});
```

- `options` extends SignalR's `IHttpConnectionOptions`. Without a `transport`, the factory uses WebSockets, so there is no transport fallback unless you set one. The factory copies your options and never changes them.
- `protocol` takes any `IHubProtocol`, such as `@microsoft/signalr-protocol-msgpack`.
- `configureSignalRHubConnection` runs after every rebuild of the native connection. Coordinate timeouts with the server: its timeout must outlast the client keep-alive interval.

## Logging

```ts
factory.create({ key: "hero", endpointUri: "/hero", options: { logger: LogLevel.Warning } });
factory.create({ key: "user", endpointUri: "/user", options: { logger: appLogger } }); // any SignalR ILogger
```

- The library logs through `options.logger`, the option SignalR itself reads, so one setting covers both.
- A `LogLevel` logs to the console from that level. An `ILogger` receives every message. Without one, the level is `LogLevel.Information`, SignalR's default.
- Closes log as `Warning` (clean) or `Error`; retries log as `Debug`, so they're hidden by default.

## Reconnection

```ts
factory.create({
  key: "notifications",
  endpointUri: "/notifications",
  options: {
    reconnectOnCleanClose: true,
    accessTokenFactory: () => getAccessToken(),
    retry: {
      backOffStrategy: { delayRetriesMs: 1000, maxDelayRetriesMs: 30000 },
      maximumAttempts: 10,
      autoReconnectRecoverInterval: 900000,
    },
  },
});
```

- Error closes reconnect while `desiredStatus` is `connected`. Clean server closes reconnect only with `reconnectOnCleanClose: true`.
- Enable `reconnectOnCleanClose` for ASP.NET servers with `CloseOnAuthenticationExpiration = true`. SignalR reports no close reason, so every clean server close becomes eligible.
- Local stops, including `setData` rebuilds and `disconnect()`, never schedule a reconnect.
- `maximumAttempts` bounds retries of a failed start and retries after a close; unset means unlimited. Connecting resets the count.
- After retries are exhausted, retrying resumes after `autoReconnectRecoverInterval` (milliseconds from exhaustion, or a `Date`; default 15 minutes).
- Leave SignalR's own `withAutomaticReconnect` and stateful reconnect off; they conflict with this retry loop.

### Retry strategies

The first strategy set wins, in this order. Delays are in milliseconds.

```ts
const custom: ReconnectionStrategyOptions = { customStrategy: (options, retryCount) => retryCount * 1000 };
// random(min, min(retryCount, max)) * intervalMs, growing with each retry
const randomBackOff: ReconnectionStrategyOptions = { randomBackOffStrategy: { min: 3, max: 15, intervalMs: 1000 } };
// min(retryCount * delayRetriesMs, maxDelayRetriesMs)
const backOff: ReconnectionStrategyOptions = { backOffStrategy: { delayRetriesMs: 1000, maxDelayRetriesMs: 30000 } };
// random(min, max) * intervalMs
const random: ReconnectionStrategyOptions = { randomStrategy: { min: 1, max: 5, intervalMs: 1000 } };
```

With none set, the default is `randomBackOffStrategy` with `{ min: 3, max: 15, intervalMs: 1000 }`.