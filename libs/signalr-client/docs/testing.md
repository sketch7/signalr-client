# Testing

```ts
const connection = {
  connectionState$: NEVER,
  connect: vi.fn((_getData?: () => Record<string, string>) => of(undefined)),
  disconnect: vi.fn(() => of(undefined)),
  on: vi.fn(() => of({ id: "1", name: "Rexxar" })),
};
const factory = { create: vi.fn(), get: () => connection };

TestBed.configureTestingModule({
  providers: [HeroHubClient, { provide: HubConnectionFactory, useValue: factory }],
});
```

## Stub the factory

- Use when: testing app code that creates or uses connections, such as a hub client service.
- Avoid when: testing the library's own connection behavior.

Stub only the members the code under test calls. Assert on what it passed in:

```ts
expect(factory.create.mock.lastCall![0].options.reconnectOnCleanClose).toBe(true);
expect(connection.connect.mock.lastCall![0]!().token).toBe("token-1"); // data runs per attempt
```

## Spy on the native connection

- Use when: testing a real `HubConnection` with events, `send`, `invoke`, or `stream`, without a server.
- Avoid when: the connection is created inside code you can't pass options to; stub the factory instead.

`configureSignalRHubConnection` receives each native connection before it starts, so spies stay in place across rebuilds. Use an absolute `endpointUri` when tests run in Node.

```ts
import { HubConnection } from "@ssv/signalr-client";

const handlers = new Map<string, (...args: unknown[]) => void>();
const hub = new HubConnection<HeroHub>({
  key: "hero",
  endpointUri: "http://localhost/hero",
  configureSignalRHubConnection: native => {
    vi.spyOn(native, "start").mockResolvedValue();
    vi.spyOn(native, "stop").mockResolvedValue();
    vi.spyOn(native, "on").mockImplementation((name, handler) => void handlers.set(name, handler));
    vi.spyOn(native, "off").mockImplementation(name => void handlers.delete(name));
    vi.spyOn(native, "invoke").mockResolvedValue({ id: "1", name: "Rexxar" });
  },
});
await lastValueFrom(hub.connect());

const next = vi.fn();
hub.on("HeroChanged").subscribe(next);
handlers.get("HeroChanged")!({ id: "1", name: "Rexxar" });
expect(next).toHaveBeenCalledWith({ id: "1", name: "Rexxar" });
```

## Mock connection builder

- Use when: testing connect, disconnect, retries, and server closes of a real `HubConnection`.
- Avoid when: the code under test calls `on`, `send`, `invoke`, or `stream`; the mock connection implements only `start`, `stop`, and `onclose`.

```ts
import * as signalr from "@microsoft/signalr";
import { HubConnection } from "@ssv/signalr-client";
import { MockSignalRHubConnectionBuilder } from "@ssv/signalr-client/testing";

vi.mock("@microsoft/signalr");

const builder = new MockSignalRHubConnectionBuilder();
vi.mocked(signalr.HubConnectionBuilder).mockImplementation(function () {
  return builder as unknown as signalr.HubConnectionBuilder;
});

const hub = new HubConnection({ key: "hero", endpointUri: "/hero" });
const backend = builder.getBackend();

backend.disconnect(new Error("server crashed")); // error close
backend.disconnect(); // clean close
```

- This is how the library tests itself. `vi.mock` must reach the library's own `@microsoft/signalr` import, which happens when the library is loaded through Vitest's transform rather than as an external dependency.
- The builder returns the same mock connection for every build; use one builder per connection.
- `getBackend()` throws until a connection is built, which happens when the `HubConnection` is created.
- The mock builder has no `withHubProtocol`, so don't combine it with the `protocol` option.