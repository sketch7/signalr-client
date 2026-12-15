# Testing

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
  },
});
await lastValueFrom(hub.connect());

const next = vi.fn();
hub.on("HeroChanged").subscribe(next);
handlers.get("HeroChanged")!({ id: "1", name: "Rexxar" });
expect(next).toHaveBeenCalledWith({ id: "1", name: "Rexxar" });
```

## Spy on the native connection

- Use when: testing events, `send`, `invoke`, or `stream` without a server.
- Avoid when: you only need connection state; the mock builder below is shorter.

`configureSignalRHubConnection` receives each real native connection before it starts, so spies stay in place across rebuilds. Use an absolute `endpointUri` when tests run in Node.

```ts
configureSignalRHubConnection: native => {
  vi.spyOn(native, "start").mockResolvedValue();
  vi.spyOn(native, "invoke").mockResolvedValue({ id: "1", name: "Rexxar" });
  vi.spyOn(native, "send").mockResolvedValue();
},
```

## Mock connection builder

- Use when: testing connect, disconnect, retries, and server closes.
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

- The builder returns the same mock connection for every build; use one builder per connection.
- `getBackend()` throws until a connection is built, which happens when the `HubConnection` is created.
- `vi.mock` must reach the library's own `@microsoft/signalr` import. If it has no effect, the library is being loaded outside Vitest's transform; inline it in Vitest's dependency config.
- The mock builder has no `withHubProtocol`, so don't combine it with the `protocol` option.