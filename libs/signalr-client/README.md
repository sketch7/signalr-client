# @ssv/signalr-client

[![CI](https://github.com/sketch7/signalr-client/actions/workflows/ci.yml/badge.svg)](https://github.com/sketch7/signalr-client/actions/workflows/ci.yml)
[![npm version](https://badge.fury.io/js/%40ssv%2Fsignalr-client.svg)](https://badge.fury.io/js/%40ssv%2Fsignalr-client)

```bash
npm install @ssv/signalr-client @microsoft/signalr rxjs
```

```ts
import { HubConnectionFactory } from "@ssv/signalr-client";

interface HeroHub {
  events: { HeroChanged(hero: Hero): void };
  methods: { GetHero(id: string): Promise<Hero> };
}

const factory = new HubConnectionFactory();
factory.create({ key: "hero", endpointUri: "/hero" });

const hub = factory.get<HeroHub>("hero");
await hub.connect();
hub.on("HeroChanged").subscribe(hero => console.log(hero.name));
```

RxJS wrapper around `@microsoft/signalr` with typed hubs, keyed connections, and reconnection strategies. ESM-only; requires `@microsoft/signalr >=8.0.0` and `rxjs >=7.8.0`. Framework-agnostic.

## Register connections

- Use when: the app talks to one or more hubs and wants them looked up by key.
- Avoid when: you need SignalR's native automatic or stateful reconnect; this library owns reconnection.

```ts
factory.create({ key: "hero", endpointUri: "/hero" }, { key: "user", endpointUri: "/userNotifications", defaultData: () => ({ locale: "en" }) });
const hub = factory.get<HeroHub>("hero"); // throws for an unknown key
factory.remove("user"); // disposes the connection
```

In Angular, provide the factory once and create connections in a service:

```ts
bootstrapApplication(App, { providers: [HubConnectionFactory] });
```

## Typed hubs

- Use when: you can describe the server hub's events, methods, and streams in an interface.
- Avoid when: names are only known at runtime; omit the type to get `UntypedHub`.

```ts
interface HeroHub {
  events: { HeroChanged(hero: Hero): void };
  methods: { ChangeGroups(groups: string[]): void; GetHero(id: string): Promise<Hero> };
  streams: { HeroUpdates(id: string): Hero };
}

await hub.send("ChangeGroups", ["heroes"]); // Promise<void>; sent at call time
const hero = await hub.invoke("GetHero", "1"); // Promise<Hero>
```

See [typed hubs](./docs/typed-hubs.md) for sections, index-signature events, and type rules.

## Connection lifecycle

- Use when: you need to connect, disconnect, observe state, or send query-string data such as a tenant.
- Avoid when: you only need to listen; `on` and `stream` wait for a connection on their own.

```ts
await hub.connect({ data: () => ({ tenant: getTenant() }), signal: AbortSignal.timeout(10_000) });
hub.connectionState$.subscribe(state => console.log(state.status));
await hub.disconnect();
```

`connect`, `disconnect`, `send`, and `invoke` return promises; `on`, `stream`, and the state streams are Observables.

See [connection](./docs/connection.md) for state, data, tokens (`accessTokenFactory`), timeouts, and reconnection.

## Streams

- Use when: the server returns an `IAsyncEnumerable` or `ChannelReader` stream.
- Avoid when: the server pushes to all clients; use an event with `on`.

```ts
const sub = hub.stream("HeroUpdates", "1").subscribe(hero => console.log(hero.name));
sub.unsubscribe(); // disposes the server stream
```

See [streams](./docs/streams.md).

## Testing

- Use when: unit-testing code that uses connections without a real server.
- Avoid when: you need a running hub; use an integration test.

```ts
TestBed.configureTestingModule({
  providers: [HeroHubClient, { provide: HubConnectionFactory, useValue: { create: vi.fn(), get: () => connection } }],
});
```

See [testing](./docs/testing.md) for factory stubs, native connection spies, and the `/testing` mock builder.

## Agent skill

The package ships the `ssv-signalr-client` skill. Link it into your agents on every install:

```json
{ "scripts": { "prepare": "skills sync -y" }, "devDependencies": { "skills": "^1.11.0" } }
```

## Links

- [Migrate to v6](https://github.com/sketch7/signalr-client/blob/main/libs/signalr-client/docs/migration-v6.md)
- [Releases](https://github.com/sketch7/signalr-client/releases)
- [Orleans Heroes](https://github.com/sketch7/orleans-heroes): a sample Angular client with a Microsoft Orleans server