# Typed hubs

```ts
interface HeroHub {
  events: {
    HeroChanged(hero: Hero): void;
    Ready(): void;
  };
  methods: {
    ChangeGroups(groups: string[]): void;
    GetHero(id: string): Promise<Hero>;
  };
  streams: {
    HeroUpdates(id: string): Hero;
  };
}

const hub = factory.get<HeroHub>("hero");
hub.on("HeroChanged"); // Observable<Hero>
hub.on("Ready"); // Observable<void>
hub.send("ChangeGroups", ["heroes"]); // Promise<void>
hub.invoke("GetHero", "1"); // Promise<Hero>
hub.stream("HeroUpdates", "1"); // Observable<Hero>
```

`HubConnection<THub extends HubDef = UntypedHub>` and `factory.get<THub>(key)` share one contract. The contract is compile-time only; nothing is validated against the server.

## Sections

- `events`: server-to-client handlers, consumed with `on`.
- `methods`: client-to-server calls, consumed with `send` (fire and forget) or `invoke` (awaits a result).
- `streams`: server streams, consumed with `stream`.

Each section is optional. Calling `on`, `send`, `invoke`, or `stream` against a missing section is a type error.

## Type rules

- Names, arguments, and results are inferred from the handler signature; there are no result type arguments.
- `invoke` and `stream` unwrap promises: `Hero` and `Promise<Hero>` both produce `Promise<Hero>` from `invoke` and `Observable<Hero>` from `stream`.
- `on` emits only the first parameter. A handler with no parameters emits `undefined` (`Observable<void>`).
- Overloaded handlers resolve to the last overload.

## Index-signature events

Use a template-literal index signature when the server raises a family of events, such as `{Entity}Changed`. Put named events and the index signature in separate object types joined with `&`:

```ts
interface AppHub {
  events: {
    HeroChanged(event: ChangeEnvelope<Hero>): void;
  } & {
    [name: `${string}Changed`]: (event: ChangeEnvelope<Entity>) => void;
  };
}

const app = factory.get<AppHub>("app");
app.on("HeroChanged"); // Observable<ChangeEnvelope<Hero>>
app.on(`${entityType}Changed`); // Observable<ChangeEnvelope<Entity>>
```

- Use when: event names are built from a runtime value and share a payload shape.
- Avoid when: every event is known up front; named handlers need no index signature.

Declaring both in one object type fails with TS2411, because `HeroChanged` would have to accept every `ChangeEnvelope<Entity>`:

```ts
// ❌ TS2411: Property 'HeroChanged' ... is not assignable to '`${string}Changed`' index type
events: {
  HeroChanged(event: ChangeEnvelope<Hero>): void;
  [name: `${string}Changed`]: (event: ChangeEnvelope<Entity>) => void;
}
```

## Untyped hubs

Omit the type argument to get `UntypedHub`: any string name, `unknown[]` arguments, and `unknown` results.

```ts
const raw = factory.get("hero"); // HubConnection<UntypedHub>
raw.on("HeroChanged"); // Observable<unknown>
```