## Index

## [`HubConnectionFactory`](#hub-connection-factory)

- Methods
  - [`create`](#create)
  - [`get`](#get)
  - [`remove`](#remove)
  - [`connectAll`](#connectall)
  - [`disconnectAll`](#disconnectall)

## [`HubConnection`](#hub-connection)

- Properties
  - [`connectionState$`](#connectionstate)
  - [`desiredStatus$`](#desiredstatus)
- Methods
  - [`connect`](#connect)
  - [`setData`](#setdata)
  - [`on`](#on)
  - [`stream`](#stream)
  - [`send`](#send)
  - [`invoke`](#invoke)
  - [`disconnect`](#disconnect)

## Hub Connection Factory

### Methods

### `create`

Allow you register one or more hub connections.

| Parameters        | Type                        | Default | Required | Description |
| ----------------- | --------------------------- | ------- | -------- | ----------- |
| connectionOptions | `...HubConnectionOptions[]` | -       | yes      | options     |

_Return_ `HubConnectionFactory`

#### HubConnectionOptions

| Name        | Type                           | Default | Required | Description                                                                                                             |
| ----------- | ------------------------------ | ------- | -------- | ----------------------------------------------------------------------------------------------------------------------- |
| key         | `string`                       | -       | yes      | Friendly name.                                                                                                          |
| endpointUri | `string`                       | -       | yes      | Hub endpoint uri which is mapped with signalr hub. eg: `/userNotifications`.                                            |
| options     | `ConnectionOptions`            | -       | no       | SignalR connection options.                                                                                             |
| defaultData | `() => Record<string, string>` | -       | no       | key value pair to be sent as query string to the server. This can be extended or overridden from `connect` or `setData` |
| protocol    | `IHubProtocol`                 | -       | no       | Signalr connection protocol.                                                                                            |

#### ConnectionOptions

Extends `@microsoft/signalr`'s `IHttpConnectionOptions`, including `accessTokenFactory`.

| Name                  | Type                          | Default | Required | Description             |
| --------------------- | ----------------------------- | ------- | -------- | ----------------------- |
| reconnectOnCleanClose | `boolean`                     | `false` | no       | Reconnect clean closes. |
| retry                 | `ReconnectionStrategyOptions` | -       | no       | Reconnection strategy.  |

- Enable `reconnectOnCleanClose` for servers using
  `CloseOnAuthenticationExpiration = true`. SignalR exposes no authentication
  expiry close reason, so all clean server closes are eligible while connected
  is the desired state. Error closes always remain eligible for reconnection.
- Reconnects evaluate query-data factories and SignalR's `accessTokenFactory`
  again. Factories should read or refresh the current token.
- `retry.maximumAttempts` bounds both retries of a failed `start()` (in addition
  to its initial call) and retries after clean or error closes. A successful
  connection resets the close retry count and backoff.
- When either budget is exhausted, the state becomes `disconnected` with
  `reason: "error.retry-limits-reached"`. Automatic retries resume after
  `retry.autoReconnectRecoverInterval` (milliseconds or a `Date`; default
  15 minutes). A duration starts when retries are exhausted.
- `disconnect()` cancels pending retries and recovery. `dispose()` also stops
  automatic reconnects. Local rebuilds caused by `setData()` retain their
  reconnect behavior without scheduling an extra clean-close retry.
- See the [README example](../README.md#reconnect-after-a-clean-server-close).

### `get`

This will retrieve a hub connection by Key.

| Parameters | Type            | Default      | Required | Description        |
| ---------- | --------------- | ------------ | -------- | ------------------ |
| THub       | `HubDefinition` | `UntypedHub` | no       | Hub contract.      |
| key        | `string`        | -            | yes      | Unique identifier. |

_Return_ `HubConnection<THub>`

### `remove`

Removes a specific hub connection by Key.

| Parameters | Type     | Default | Required | Description        |
| ---------- | -------- | ------- | -------- | ------------------ |
| key        | `string` | -       | yes      | Unique identifier. |

_Return_ `void`

### `connectAll`

Iterates on all available connections and connects.

| Parameters | Type | Default | Required | Description |
| ---------- | ---- | ------- | -------- | ----------- |
| -          | -    | -       | -        | -           |

_Return_ `void`

### `disconnectAll`

Iterates on all available connections and disconnects.

| Parameters | Type | Default | Required | Description |
| ---------- | ---- | ------- | -------- | ----------- |
| -          | -    | -       | -        | -           |

_Return_ `void`

## Hub Connection

### Properties

### `connectionState$`

Subscribes for connection state updates.

_Return_ `Observable<ConnectionState>`

- A close with an error emits `{ status: "disconnected", reason: "error", data: { name, message } }`.
- A clean close emits `{ status: "disconnected" }`. This does not distinguish an expired token from another clean server close or a user-requested disconnect. Automatic reconnection also checks the desired connection state.

### `desiredStatus$`

Subscribes for the desired connection status: `connected` after `connect`, `disconnected` after `disconnect`. `desiredStatus` reads the current value.

_Return_ `Observable<DesiredConnectionStatus>`

- Tells a close the app asked for from one it did not: a `disconnected` connection state while `desiredStatus` is `connected` was not requested.

### Hub definition

```ts
interface Hero {
  id: string;
  name: string;
}
interface Entity {
  id: string;
}
interface ChangeEnvelope<T> {
  payload: T;
}

interface AppHub {
  events: {
    HeroChanged(event: ChangeEnvelope<Hero>): void;
    Ready(): void;
  } & {
    [name: `${string}Changed`]: (event: ChangeEnvelope<Entity>) => void;
  };
  methods: {
    ChangeGroups(groups: string[]): void;
    GetHero(id: string): Hero; // Promise<Hero> also produces Observable<Hero>
  };
  streams: {
    HeroUpdates(id: string): Hero;
  };
}

const hub = factory.get<AppHub>("app");
hub.on("HeroChanged"); // Observable<ChangeEnvelope<Hero>>
hub.send("ChangeGroups", ["heroes"]); // Observable<void>
hub.invoke("GetHero", "1"); // Observable<Hero>
hub.stream("HeroUpdates", "1"); // Observable<Hero>
```

Each section is optional. Calls against a missing section are type errors. A section can use named handlers alone; combine specific events and a template-literal index signature with `&` to avoid TypeScript's strict parameter-variance conflict.

`HubConnection<THub extends HubDefinition = UntypedHub>` and `factory.get<THub>(key)` use the same contract. Omitting the hub type selects `UntypedHub`: any string name, `unknown[]` arguments, and `unknown` results (`send` still returns `Observable<void>`). The factory binds your declared contract to the connection; it does not validate the server at runtime.

The public hub types are `HubDefinition` and `UntypedHub`. Overloaded handlers resolve to the last overload for arguments and results.

### Methods

### `connect`

Connect with the specific hub connection.

_notes_

- The `data` function will be triggered on every reconnect. This will allow any data which is stale (example: auth token) will be refreshed.

| Parameters | Type                            | Default | Required | Description                                                                                           |
| ---------- | ------------------------------- | ------- | -------- | ----------------------------------------------------------------------------------------------------- |
| data       | `() => Record<string, string> ` | -       | -        | key value pair which will be sent as query string. This can will extend or override the `defaultData` |

_Return_ `Observable<void>`

### `setData`

Send data with a specific connection as query string.
When calling this method, it will automatically disconnects, sets data and depending the previous connection state it will either reconnect or not.

_notes_

- If before calling this method the connection was disconnected, this will only set the data.
- The `data` function will be triggered on every reconnect. This will allow any data which is stale (example: auth token) will be refreshed.

| Parameters | Type                            | Default | Required | Description                                                                                           |
| ---------- | ------------------------------- | ------- | -------- | ----------------------------------------------------------------------------------------------------- |
| data       | `() => Record<string, string> ` | -       | -        | key value pair which will be sent as query string. This can will extend or override the `defaultData` |

_Return_ `void`

### `on`

```ts
hub.on("HeroChanged"); // Observable<ChangeEnvelope<Hero>>
hub.on("Ready"); // Observable<void>
const entity: string = "Property";
hub.on(`${entity}Changed`); // Observable<ChangeEnvelope<Entity>>
```

Accepts an `events` name and emits only the handler's first parameter. Additional event arguments are ignored. A handler with no parameters emits `undefined` (`Observable<void>`). Results are inferred; remove explicit `on<TResult>` type arguments.

### `stream`

```ts
hub.stream("HeroUpdates", "1"); // Observable<Hero>
```

Accepts a `streams` name and its declared `Parameters`. Returns `Observable<Awaited<ReturnType>>`, so both `Hero` and `Promise<Hero>` handlers produce `Observable<Hero>`. Results are inferred; remove explicit `stream<TResult>` type arguments.

Unsubscribing disposes the native SignalR stream subscription and, while connected, still sends `StreamUnsubscribe`.

### `send`

```ts
hub.send("ChangeGroups", ["heroes"]); // Observable<void>
```

Accepts a `methods` name and its declared `Parameters`. Use `invoke` when you need the response. Stream teardown sends the internal `StreamUnsubscribe` command privately; it is not added to your hub's public method names.

### `invoke`

```ts
hub.invoke("GetHero", "1"); // Observable<Hero>
```

Accepts a `methods` name and its declared `Parameters`. Returns `Observable<Awaited<ReturnType>>`, so both `Hero` and `Promise<Hero>` handlers produce `Observable<Hero>`. Results are inferred; remove explicit `invoke<TResult>` type arguments.

### `disconnect`

Disconnect from a specific hub connection.

| Parameters | Type | Default | Required | Description |
| ---------- | ---- | ------- | -------- | ----------- |
| -          | -    | -       | -        | -           |

_Return_ `Observable<void>`