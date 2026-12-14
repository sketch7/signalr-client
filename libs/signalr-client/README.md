[projectUri]: https://github.com/sketch7/signalr-client
[changeLog]: ../../CHANGELOG.md
[developmentWorkflowWiki]: ../../docs/DEVELOPMENT-WORKFLOW.md
[apiWiki]: ../../docs/API.md
[npm]: https://www.npmjs.com/package/@ssv/signalr-client

# @ssv/signalr-client

[![CI](https://github.com/sketch7/signalr-client/actions/workflows/ci.yml/badge.svg)](https://github.com/sketch7/signalr-client/actions/workflows/ci.yml)
[![npm version](https://badge.fury.io/js/%40ssv%2Fsignalr-client.svg)](https://badge.fury.io/js/%40ssv%2Fsignalr-client)

SignalR client library built on top of **@microsoft/signalr**. This gives you more features and easier to use.

**Quick links**

[Change logs][changeLog] | [Project Repository][projectUri] | [API Documentation][apiWiki]

## Features

- Fully **TypeScript** and **ReactiveX**
- Multiple hub connections state management
- Connection state notifications
- Update connection details easily without losing current connection state
- Subscriptions are handled through **RxJS** streams
- Reconnection strategies
  - Random strategy
  - BackOff strategy
  - Random BackOff strategy
  - Custom strategy
- Auto re-subscriptions after getting disconnected and re-connected
- Contains minimal dependencies (**SignalR** and **RxJS** only)
- **No constraints** with any framework
- Designed to be straight forward integrated with **any framework** such as _[Angular](#angular-adapter)_, _Aurelia_, _React_, _Vue_, etc...

## Samples

- Real world example [(_**Orleans Heroes**_)](https://github.com/sketch7/orleans-heroes):
  - Client: Angular
  - Server: Microsoft Orleans integrated with [Sketch7 SignalR](https://github.com/sketch7/SignalR.Orleans)
- [Angular basic example](#angular-basic-example)

## Installation

Get library via [npm]

```bash
npm install @ssv/signalr-client @microsoft/signalr rxjs
```

Version 6 is **ESM-only** and requires **@microsoft/signalr >=8.0.0** and **RxJS >=7.8.0**. Use ES module imports; CommonJS bundles and legacy deep imports are no longer provided.

```ts
import { HubConnectionFactory } from "@ssv/signalr-client";
import { MockSignalRHubConnectionBuilder } from "@ssv/signalr-client/testing";
```

The published package contains built JavaScript and declarations. A sibling workspace linking this repository may enable `customConditions: ["@ssv/source"]` to resolve the TypeScript sources directly; that condition is stripped from the published manifest, so registry consumers with the same compiler setting still resolve the built files.

## API Documentation

Check out the [API Documentation Page][apiWiki].

## Usage

There are **three simple steps**:

1. Register `HubConnectionFactory` in your DI eco system
2. In application bootstrap:
   - Register one or more hub connections (by injecting `HubConnectionFactory` and using `create`)
3. Somewhere in your components/services you need:
   - Inject `HubConnectionFactory` and call method `get` by passing the `key` for a specific hub connection, this will return `HubConnection`
   - Use `HubConnection` to use enhanced signalr features

### Typed hubs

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
    GetHero(id: string): Promise<Hero>;
  };
  streams: {
    HeroUpdates(id: string): Hero;
  };
}

const factory = new HubConnectionFactory();
factory.create({ key: "app", endpointUri: "/app" });
const hub = factory.get<AppHub>("app");
hub.connect().subscribe();
hub.on("HeroChanged").subscribe(event => console.log(event.payload.name));
hub.send("ChangeGroups", ["heroes"]).subscribe();
hub.invoke("GetHero", "1").subscribe(hero => console.log(hero.name));
hub.stream("HeroUpdates", "1").subscribe(hero => console.log(hero.name));
const entity: string = "Property";
hub.on(`${entity}Changed`); // inferred, no cast needed
```

- Each section is optional; calls against a missing section are type errors.
- Use `&` when combining specific events and a template-literal index signature to avoid TypeScript's strict parameter-variance conflict. Named handlers alone need no intersection.
- `on` forwards only the first event argument; a handler with no parameters emits `undefined` (`Observable<void>`).
- `invoke` unwraps promise results; `stream` emits the declared return type unchanged.
- Omit the hub type for `UntypedHub`: any string name, `unknown[]` arguments, and `unknown` results.
- Version 6 removes explicit result generics from `on`, `invoke`, and `stream`; declare results in the hub contract.

### SignalR timeouts

Use `configureSignalRHubConnection` to set timeouts after each underlying connection is built. Coordinate these values with the server; a server timeout should allow enough time for its keep-alive interval.

```ts
factory.create({
  key: "hero",
  endpointUri: "/hero",
  configureSignalRHubConnection: hub => {
    hub.serverTimeoutInMilliseconds = 60000;
    hub.keepAliveIntervalInMilliseconds = 15000;
  },
});
```

The wrapper owns reconnection, including failed starts and query-data refresh. Enable neither native automatic reconnect nor stateful reconnect alongside it without a separate integration design.

## Angular Adapter

1. Register `HubConnectionFactory` as a **Provider**

You're all set! Now it's fully integrated with your Angular application.

Continue from the [vanilla usage - step 2](#usage) onwards

### Angular Basic Example

```ts
import { HubConnectionFactory } from "@ssv/signalr-client";

@NgModule({
  providers: [
    HubConnectionFactory,
    ...
  ]
})
export class AppModule {

    constructor(factory: HubConnectionFactory) {
    factory.create(
      { key: "hero", endpointUri: "/hero" },
      { key: "user", endpointUri: "/userNotifications" }
    );
  }
}
```

_sample usage in components:_

```ts
import { Component, OnInit, OnDestroy } from "@angular/core";
import { HubConnectionFactory, HubConnection } from "@ssv/signalr-client";

@Component({
  selector: "hero-detail",
  templateUrl: "./hero-detail.component.html",
})
export class HeroDetailComponent implements OnInit, OnDestroy {
  private hubConnection: HubConnection<HeroHub>;
  private readonly _destroy$ = new Subject<void>();

  constructor(hubFactory: HubConnectionFactory) {
    this.hubConnection = hubFactory.get<HeroHub>("hero");
  }

  ngOnInit(): void {
    this.hubConnection
      .connect()
      .pipe(takeUntil(this._destroy$))
      .subscribe(() => console.log(`connected!!`));

    this.hubConnection
      .on("HeroChanged")
      .pipe(takeUntil(this._destroy$))
      .subscribe(x => console.log(`hero :: singed :: update received`, x));
  }

  ngOnDestroy() {
    this._destroy$.next();
    this._destroy$.complete();
  }
}

export interface HeroHub {
  events: { HeroChanged(hero: Hero): void };
}

export interface Hero {
  id: string;
  name: string;
  health: number;
}
```

### Raw Basic Example

Create an instance of `HubConnectionFactory` ideally will be registered into your DI (if you're using any library) or you can create instance manually.

Step 1:

- Register Hubs in the `HubConnectionFactory`

```ts
import { HubConnectionFactory, HubConnection } from "@ssv/signalr-client";

const hubFactory = new HubConnectionFactory();
hubFactory.create({ key: "hero", endpointUri: "/hero" }, { key: "user", endpointUri: "http://localhost:62551/real-time/user" });
```

Step2:

- Get Hub by Key
- Connect
- subscribe for `on`

```ts
const hubConnection = hubFactory.get<HeroHub>("hero");
const hubConnection$$ = hubConnection.connect().subscribe(() => {
  console.log(`connected!`);
});

const data$$ = hubConnection.on("HeroChanged").subscribe(val => {
  console.log(`send :: data received >>>`, val);
});
```

### Reconnect after a clean server close

```ts
const hubFactory = new HubConnectionFactory();
hubFactory.create({
  key: "notifications",
  endpointUri: "/notifications",
  options: {
    reconnectOnCleanClose: true,
    accessTokenFactory: () => getCurrentAccessToken(),
    retry: {
      backOffStrategy: { delayRetriesMs: 1000, maxDelayRetriesMs: 30000 },
      maximumAttempts: 10,
      autoReconnectRecoverInterval: 900000,
    },
  },
});

const hub = hubFactory.get("notifications");
hub.connect().subscribe();
// On logout, call hub.disconnect() to cancel pending reconnects.
```

- Enable this for ASP.NET `CloseOnAuthenticationExpiration = true`. It defaults
  to `false` and applies to all clean server closes while the hub is wanted.
- Reconnects read fresh tokens and query data. Start retries and close retries
  use `maximumAttempts`; exhausted retries resume after the recovery interval.
  See [ConnectionOptions](docs/API.md#connectionoptions) for details.

### Contributions

Check out the [development guide][developmentWorkflowWiki].