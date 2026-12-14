import type { Observable } from "rxjs";
import { expectTypeOf } from "vitest";

import { HubConnection, HubConnectionFactory } from "./signalr-client";
import type {
	HubDefinition,
	UntypedHub,
	HubEventName,
	HubEventArgs,
	HubEventResult,
	HubMethodName,
	HubMethodArgs,
	HubMethodResult,
	HubStreamName,
	HubStreamArgs,
	HubStreamResult,
} from "./signalr-client";

interface Entity {
	id: string;
}
interface Hero extends Entity {
	name: string;
}
interface Envelope<T> {
	entity: T;
}
interface AppHub {
	events: {
		HeroChanged(event: Envelope<Hero>): void;
		Message(event: Hero, revision: number): void;
		Ready(): void;
		Optional(event?: Hero): void;
	} & {
		[name: `${string}Changed`]: (event: Envelope<Entity>) => void;
	};
	methods: {
		ChangeGroups(changes: string[]): void;
		GetHero(id: string): Hero;
		GetHeroAsync(id: string): Promise<Hero>;
		Search(query: string, limit?: number): Hero[];
		Notify(...ids: string[]): void;
	};
	streams: {
		HeroUpdates(id: string): Hero;
		AsyncItems(): Promise<Hero>;
	};
}

// Checked by tsc through the test target; these calls must never execute.
function typedCalls(connection: HubConnection<AppHub>, factory: HubConnectionFactory, entity: string) {
	expectTypeOf(connection.on("HeroChanged")).toEqualTypeOf<Observable<Envelope<Hero>>>();
	expectTypeOf(connection.on(`${entity}Changed`)).toEqualTypeOf<Observable<Envelope<Entity>>>();
	expectTypeOf(connection.on("Message")).toEqualTypeOf<Observable<Hero>>();
	expectTypeOf(connection.on("Ready")).toEqualTypeOf<Observable<void>>();
	expectTypeOf(connection.on("Optional")).toEqualTypeOf<Observable<Hero | undefined>>();
	expectTypeOf(connection.send("ChangeGroups", ["heroes"])).toEqualTypeOf<Observable<void>>();
	expectTypeOf(connection.invoke("GetHero", "1")).toEqualTypeOf<Observable<Hero>>();
	expectTypeOf(connection.invoke("GetHeroAsync", "1")).toEqualTypeOf<Observable<Hero>>();
	expectTypeOf(connection.invoke("ChangeGroups", [])).toEqualTypeOf<Observable<void>>();
	expectTypeOf(connection.invoke("Search", "hero")).toEqualTypeOf<Observable<Hero[]>>();
	connection.send("Search", "hero", 10);
	connection.send("Notify", "1", "2");
	expectTypeOf(connection.stream("HeroUpdates", "1")).toEqualTypeOf<Observable<Hero>>();
	expectTypeOf(connection.stream("AsyncItems")).toEqualTypeOf<Observable<Promise<Hero>>>();
	expectTypeOf(factory.get<AppHub>("app")).toEqualTypeOf<HubConnection<AppHub>>();

	// @ts-expect-error Unknown event name.
	connection.on("Missing");
	// @ts-expect-error Methods are not events.
	connection.on("GetHero");
	// @ts-expect-error Event results come from the hub, not a result type argument.
	connection.on<Hero>("HeroChanged");
	// @ts-expect-error Unknown method name.
	connection.send("Missing");
	// @ts-expect-error Events are not methods.
	connection.send("HeroChanged", { entity: { id: "1", name: "hero" } });
	// @ts-expect-error Internal stream teardown is not a public hub method.
	connection.send("StreamUnsubscribe", "HeroUpdates", "1");
	// @ts-expect-error Wrong method argument type.
	connection.send("ChangeGroups", "heroes");
	// @ts-expect-error Missing method argument.
	connection.invoke("GetHero");
	// @ts-expect-error Wrong method argument type.
	connection.invoke("GetHero", 1);
	// @ts-expect-error Extra method argument.
	connection.invoke("GetHero", "1", "extra");
	// @ts-expect-error Invocation results come from the hub.
	connection.invoke<Hero>("GetHero", "1");
	// @ts-expect-error Unknown invocation name.
	connection.invoke("Missing");
	// @ts-expect-error Unknown stream name.
	connection.stream("Missing");
	// @ts-expect-error Methods are not streams.
	connection.stream("GetHero", "1");
	// @ts-expect-error Wrong stream argument type.
	connection.stream("HeroUpdates", 1);
	// @ts-expect-error Missing stream argument.
	connection.stream("HeroUpdates");
	// @ts-expect-error Extra stream argument.
	connection.stream("HeroUpdates", "1", "extra");
	// @ts-expect-error Stream results come from the hub.
	connection.stream<Hero>("HeroUpdates", "1");
}

function missingSections(
	events: HubConnection<Pick<AppHub, "events">>,
	methods: HubConnection<Pick<AppHub, "methods">>,
	streams: HubConnection<Pick<AppHub, "streams">>,
	empty: HubConnection<{}>,
) {
	// @ts-expect-error No methods section.
	events.send("ChangeGroups", []);
	// @ts-expect-error No methods section.
	events.invoke("GetHero", "1");
	// @ts-expect-error No streams section.
	events.stream("HeroUpdates", "1");
	// @ts-expect-error No events section.
	methods.on("Ready");
	// @ts-expect-error No events section.
	streams.on("Ready");
	// @ts-expect-error No events section.
	empty.on("Ready");
	// @ts-expect-error No methods section.
	empty.send("ChangeGroups", []);
	// @ts-expect-error No methods section.
	empty.invoke("GetHero", "1");
	// @ts-expect-error No streams section.
	empty.stream("HeroUpdates", "1");
}

function untypedCalls(connection: HubConnection, factory: HubConnectionFactory) {
	expectTypeOf(connection.on("anything")).toEqualTypeOf<Observable<unknown>>();
	expectTypeOf(connection.send("anything", 1, "two", {})).toEqualTypeOf<Observable<void>>();
	expectTypeOf(connection.invoke("anything", 1, "two", {})).toEqualTypeOf<Observable<unknown>>();
	expectTypeOf(connection.stream("anything", 1, "two", {})).toEqualTypeOf<Observable<unknown>>();
	expectTypeOf(factory.get("app")).toEqualTypeOf<HubConnection<UntypedHub>>();
	expectTypeOf(new HubConnection({ key: "app", endpointUri: "/app" })).toEqualTypeOf<HubConnection<UntypedHub>>();
}

it("derives names, arguments and results from hub sections", () => {
	expectTypeOf(typedCalls).toBeFunction();
	expectTypeOf(missingSections).toBeFunction();
	expectTypeOf(untypedCalls).toBeFunction();
	expectTypeOf<AppHub>().toExtend<HubDefinition>();
	expectTypeOf<HubEventName<AppHub>>().toEqualTypeOf<`${string}Changed` | "Message" | "Ready" | "Optional">();
	expectTypeOf<HubEventArgs<AppHub, "HeroChanged">>().toEqualTypeOf<[event: Envelope<Hero>]>();
	expectTypeOf<HubEventResult<AppHub, "HeroChanged">>().toEqualTypeOf<Envelope<Hero>>();
	expectTypeOf<HubMethodName<AppHub>>().toEqualTypeOf<keyof AppHub["methods"]>();
	expectTypeOf<HubMethodArgs<AppHub, "GetHero">>().toEqualTypeOf<[id: string]>();
	expectTypeOf<HubMethodResult<AppHub, "GetHeroAsync">>().toEqualTypeOf<Hero>();
	expectTypeOf<HubStreamName<AppHub>>().toEqualTypeOf<keyof AppHub["streams"]>();
	expectTypeOf<HubStreamArgs<AppHub, "HeroUpdates">>().toEqualTypeOf<[id: string]>();
	expectTypeOf<HubStreamResult<AppHub, "HeroUpdates">>().toEqualTypeOf<Hero>();
	expectTypeOf<HubEventName<{}>>().toEqualTypeOf<never>();
	expectTypeOf<HubMethodName<{}>>().toEqualTypeOf<never>();
	expectTypeOf<HubStreamName<{}>>().toEqualTypeOf<never>();
});