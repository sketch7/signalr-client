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

| Name        | Type                       | Default | Required | Description                                                                                                             |
| ----------- | -------------------------- | ------- | -------- | ----------------------------------------------------------------------------------------------------------------------- |
| key         | `string`                   | -       | yes      | Friendly name.                                                                                                          |
| endpointUri | `string`                   | -       | yes      | Hub endpoint uri which is mapped with signalr hub. eg: `/userNotifications`.                                            |
| options     | `ConnectionOptions`        | -       | no       | SignalR connection options.                                                                                             |
| defaultData | `() => Dictionary<string>` | -       | no       | key value pair to be sent as query string to the server. This can be extended or overridden from `connect` or `setData` |
| protocol    | `IHubProtocol`             | -       | no       | Signalr connection protocol.                                                                                            |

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

| Parameters | Type     | Default | Required | Description        |
| ---------- | -------- | ------- | -------- | ------------------ |
| THub       | `THub`   | -       | yes      | Response type.     |
| key        | `string` | -       | yes      | Unique identifier. |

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

### Methods

### `connect`

Connect with the specific hub connection.

_notes_

- The `data` function will be triggered on every reconnect. This will allow any data which is stale (example: auth token) will be refreshed.

| Parameters | Type                        | Default | Required | Description                                                                                           |
| ---------- | --------------------------- | ------- | -------- | ----------------------------------------------------------------------------------------------------- |
| data       | `() => Dictionary<string> ` | -       | -        | key value pair which will be sent as query string. This can will extend or override the `defaultData` |

_Return_ `Observable<void>`

### `setData`

Send data with a specific connection as query string.
When calling this method, it will automatically disconnects, sets data and depending the previous connection state it will either reconnect or not.

_notes_

- If before calling this method the connection was disconnected, this will only set the data.
- The `data` function will be triggered on every reconnect. This will allow any data which is stale (example: auth token) will be refreshed.

| Parameters | Type                        | Default | Required | Description                                                                                           |
| ---------- | --------------------------- | ------- | -------- | ----------------------------------------------------------------------------------------------------- |
| data       | `() => Dictionary<string> ` | -       | -        | key value pair which will be sent as query string. This can will extend or override the `defaultData` |

_Return_ `void`

### `on`

Subscribe to particular topic.

| Parameters | Type      | Default | Required | Description                                                      |
| ---------- | --------- | ------- | -------- | ---------------------------------------------------------------- |
| TResult    | `TResult` | -       | yes      | TResult returned response.                                       |
| topicName  | `string`  | -       | yes      | Any data that will be dispatched on this topic will be received. |

_Return_ `Observable<TResult>`

### `stream`

Subscribe to particular stream on the server hub.

- Unsubscribing disposes the native SignalR stream subscription and, while connected, still sends `StreamUnsubscribe`.

| Parameters | Type      | Default | Required | Description                                                                         |
| ---------- | --------- | ------- | -------- | ----------------------------------------------------------------------------------- |
| TResult    | `TResult` | -       | yes      | TResult returned response.                                                          |
| methodName | `string`  | -       | yes      | `MethodName` which exists on the server hub.                                        |
| ...args    | `any[]`   | -       | no       | Any parameters which will be send to the server hub when invoking the `MethodName`. |

_Return_ `Observable<TResult>`

### `send`

Dispatch a message to communicates with the server hub.

_note:_ This doesn't return any response. If you need any response from the server hub use `invoke` instead.

| Parameters | Type     | Default | Required | Description                                                                         |
| ---------- | -------- | ------- | -------- | ----------------------------------------------------------------------------------- |
| methodName | `string` | -       | yes      | `MethodName` which exists on the server hub.                                        |
| ...args    | `any[]`  | -       | no       | Any parameters which will be send to the server hub when invoking the `MethodName`. |

_Return_ `Observable<void>`

### `invoke`

Dispatch a message to communicates with the server hub and the server hub will return a response.

_note:_ If you do not need to wait for any response, use `send` instead.

| Parameters | Type      | Default | Required | Description                                                                         |
| ---------- | --------- | ------- | -------- | ----------------------------------------------------------------------------------- |
| TResult    | `TResult` | -       | yes      | TResult returned response.                                                          |
| methodName | `string`  | -       | yes      | `MethodName` which exists on the server hub.                                        |
| ...args    | `any[]`   | -       | no       | Any parameters which will be send to the server hub when invoking the `MethodName`. |

_Return_ `Observable<TResult>`

### `disconnect`

Disconnect from a specific hub connection.

| Parameters | Type | Default | Required | Description |
| ---------- | ---- | ------- | -------- | ----------- |
| -          | -    | -       | -        | -           |

_Return_ `Observable<void>`