# TODO

Follow-ups after 6.0, ranked by value. Sizes: S (hours), M (days), L (a separate project).

## Bugs

- [ ] **`factory.create` leaks a replaced connection (S)**: a duplicate key overwrites the hub without disposing it; SKILL.md documents this as a pitfall instead.
- [ ] **`on()`/`stream()` don't complete on dispose (S)**: subscribers to a disposed hub keep an inner subscription and a native handler.
- [ ] **`setData` during a stuck start waits for the HTTP timeout (S)**: the rebuild awaits `stop()`, which waits on the pending negotiate; reuse the background stop that `disconnect()` uses.

## Features and refactors

- [ ] **Use SignalR's state instead of the internal state machine (M)**: read the native `state` and the start/stop promises instead of `#internalConnStatus$`/`#stopping`, removing the stale-connection race class at its root.
- [ ] **Typed client results (M)**: add a `handlers` section to `HubDef` and `hub.handle(name, fn)` with return values; it is the last untyped hub surface.
- [ ] **Angular entry `@ssv/signalr-client/angular` (M)**: `provideSignalR()`, `injectHub<T>(key)`, and a `connectionState` signal remove the per-app hub client boilerplate.
- [ ] **Typed fake hub for consumers (S-M)**: `createFakeHub<AppHub>()` with `emit`, `invoke` stubs, and a settable state replaces the native-spy recipe and the untyped mock builder.
- [ ] **Put StreamUnsubscribe behind an option, then remove it (S)**: native `dispose()` already sends CancelInvocation; add `legacyStreamUnsubscribe: true` in 6.x and default it off in 7.
- [ ] **`Symbol.asyncDispose` (S)**: `await using hub` makes cleanup in tests and scripts one line; build on the disposed guard.
- [ ] **Async data factories (S)**: `data: () => Record<string, string> | Promise<Record<string, string>>` lets query data refresh before a reconnect.
- [ ] **Split `hub-connection.ts` (S)**: move reconnection, streams/events, and connect/disconnect into slices, after the state-machine change so the churn happens once.
- [ ] **Framework-agnostic state callback (S)**: a `connectionState` getter plus a `subscribe` callback; skip it if the Angular entry lands.
- [ ] **AsyncIterable streams (S)**: `for await (const x of hub.streamIterable(...))`; low value for an RxJS-first library, so only on demand.
- [ ] **MessagePack docs (S)**: setup, Date/Map caveats, and server pairing on one page.
- [ ] **HubDef codegen from .NET hubs (L)**: generate `events`/`methods`/`streams` from C# hub and client interfaces; high value but a separate tool.
- [ ] **Evaluate SignalR stateful reconnect (M, research)**: it buffers messages across drops, which our loop can't, but conflicts with clean-close reconnect and query-data refresh.
- [ ] **Devtools (L, low)**: a state and event timeline panel; the logger and `connectionState$` already cover most needs.