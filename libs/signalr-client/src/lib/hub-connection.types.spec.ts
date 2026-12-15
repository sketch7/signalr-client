import type { Observable } from "rxjs";
import { expectTypeOf } from "vitest";

import {
	type ConnectionState,
	type ConnectionStateReason,
	type ConnectionStatus,
	type DesiredConnectionStatus,
	HubConnection,
	HubConnectionFactory,
	type UntypedHub,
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
	expectTypeOf(connection.send("ChangeGroups", ["heroes"])).toEqualTypeOf<Promise<void>>();
	expectTypeOf(connection.invoke("GetHero", "1")).toEqualTypeOf<Promise<Hero>>();
	expectTypeOf(connection.invoke("GetHeroAsync", "1")).toEqualTypeOf<Promise<Hero>>();
	expectTypeOf(connection.invoke("ChangeGroups", [])).toEqualTypeOf<Promise<void>>();
	expectTypeOf(connection.invoke("Search", "hero")).toEqualTypeOf<Promise<Hero[]>>();
	void connection.send("Search", "hero", 10);
	void connection.send("Notify", "1", "2");
	expectTypeOf(connection.stream("HeroUpdates", "1")).toEqualTypeOf<Observable<Hero>>();
	expectTypeOf(connection.stream("AsyncItems")).toEqualTypeOf<Observable<Hero>>();
	expectTypeOf(factory.get<AppHub>("app")).toEqualTypeOf<HubConnection<AppHub>>();
	expectTypeOf(connection.connect({ data: () => ({ tenant: "1" }), signal: AbortSignal.timeout(1) })).toEqualTypeOf<Promise<void>>();
	expectTypeOf(connection.disconnect()).toEqualTypeOf<Promise<void>>();
	expectTypeOf(factory.connectAll()).toEqualTypeOf<Promise<void>>();
	expectTypeOf(factory.disconnectAll()).toEqualTypeOf<Promise<void>>();

	// @ts-expect-error Unknown event name.
	connection.on("Missing");
	// @ts-expect-error Methods are not events.
	connection.on("GetHero");
	// @ts-expect-error Event results come from the hub, not a result type argument.
	connection.on<Hero>("HeroChanged");
	// @ts-expect-error Unknown method name.
	void connection.send("Missing");
	// @ts-expect-error Events are not methods.
	void connection.send("HeroChanged", { entity: { id: "1", name: "hero" } });
	// @ts-expect-error Internal stream teardown is not a public hub method.
	void connection.send("StreamUnsubscribe", "HeroUpdates", "1");
	// @ts-expect-error Wrong method argument type.
	void connection.send("ChangeGroups", "heroes");
	// @ts-expect-error Missing method argument.
	void connection.invoke("GetHero");
	// @ts-expect-error Wrong method argument type.
	void connection.invoke("GetHero", 1);
	// @ts-expect-error Extra method argument.
	void connection.invoke("GetHero", "1", "extra");
	// @ts-expect-error Invocation results come from the hub.
	void connection.invoke<Hero>("GetHero", "1");
	// @ts-expect-error Unknown invocation name.
	void connection.invoke("Missing");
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
	// @ts-expect-error connect takes options, not the data factory.
	void connection.connect(() => ({ tenant: "1" }));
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
	void events.send("ChangeGroups", []);
	// @ts-expect-error No methods section.
	void events.invoke("GetHero", "1");
	// @ts-expect-error No streams section.
	events.stream("HeroUpdates", "1");
	// @ts-expect-error No events section.
	methods.on("Ready");
	// @ts-expect-error No events section.
	streams.on("Ready");
	// @ts-expect-error No events section.
	empty.on("Ready");
	// @ts-expect-error No methods section.
	void empty.send("ChangeGroups", []);
	// @ts-expect-error No methods section.
	void empty.invoke("GetHero", "1");
	// @ts-expect-error No streams section.
	empty.stream("HeroUpdates", "1");
}

function untypedCalls(connection: HubConnection, factory: HubConnectionFactory) {
	expectTypeOf(connection.on("anything")).toEqualTypeOf<Observable<unknown>>();
	expectTypeOf(connection.send("anything", 1, "two", {})).toEqualTypeOf<Promise<void>>();
	expectTypeOf(connection.invoke("anything", 1, "two", {})).toEqualTypeOf<Promise<unknown>>();
	expectTypeOf(connection.stream("anything", 1, "two", {})).toEqualTypeOf<Observable<unknown>>();
	expectTypeOf(factory.get("app")).toEqualTypeOf<HubConnection<UntypedHub>>();
	expectTypeOf(new HubConnection({ key: "app", endpointUri: "/app" })).toEqualTypeOf<HubConnection<UntypedHub>>();
}

function optionalMethods(connection: HubConnection<{ methods?: AppHub["methods"] }>) {
	expectTypeOf(connection.invoke("GetHero", "1")).toEqualTypeOf<Promise<Hero>>();
	expectTypeOf(connection.send("ChangeGroups", ["heroes"])).toEqualTypeOf<Promise<void>>();
	// @ts-expect-error Optional methods still enforce their argument types.
	void connection.invoke("GetHero", 1);
	// @ts-expect-error Optional methods still enforce their names.
	void connection.send("Missing");
}

function migrationGuards(factory: HubConnectionFactory) {
	// @ts-expect-error Legacy flat hubs must migrate to the section-based definition.
	new HubConnection<{ UpdateHero: string }>({ key: "hero", endpointUri: "/hero" });
	// @ts-expect-error The factory also rejects legacy flat hubs.
	factory.get<{ UpdateHero: string }>("hero");
	// @ts-expect-error Use the default UntypedHub instead of unknown.
	factory.get<unknown>("hero");
}

function statusValues(connection: HubConnection) {
	expectTypeOf<ConnectionStatus>().toEqualTypeOf<"disconnected" | "connecting" | "connected">();
	expectTypeOf<DesiredConnectionStatus>().toEqualTypeOf<"disconnected" | "connected">();
	expectTypeOf(connection.connectionState.status).toEqualTypeOf<ConnectionStatus>();
	const status: ConnectionStatus = "connected";
	const desired: DesiredConnectionStatus = "connected";
	// @ts-expect-error Unknown status.
	const unknownStatus: ConnectionStatus = "ready";
	// @ts-expect-error Status types are plain string unions with no runtime value.
	const statusValue = ConnectionStatus.connected;
	return [status, desired, unknownStatus, statusValue];
}

function stateReasons(state: ConnectionState) {
	expectTypeOf<ConnectionStateReason>().toEqualTypeOf<"error" | "reconnecting" | "error.retry-limits-reached">();
	if (state.reason === "error") {
		expectTypeOf(state.status).toEqualTypeOf<"disconnected">();
		expectTypeOf(state.data).toEqualTypeOf<{ name: string; message: string }>();
	}
	if (state.reason === "reconnecting") {
		expectTypeOf(state.status).toEqualTypeOf<"connecting">();
		expectTypeOf(state.data).toEqualTypeOf<{ retryCount: number; maximumAttempts: number | undefined; nextRetryMs: number }>();
	}
	if (state.reason === "error.retry-limits-reached") {
		expectTypeOf(state.data).toEqualTypeOf<undefined>();
	}
	if (!state.reason) {
		expectTypeOf(state.data).toEqualTypeOf<undefined>();
	}
	// @ts-expect-error Reasons are a closed set.
	const unknownReason: ConnectionStateReason = "timeout";
	// @ts-expect-error A reconnecting state carries retry data.
	const missingData: ConnectionState = { status: "connecting", reason: "reconnecting" };
	return [unknownReason, missingData];
}

it("derives names, arguments and results from hub sections", () => {
	expectTypeOf(typedCalls).toBeFunction();
	expectTypeOf(missingSections).toBeFunction();
	expectTypeOf(untypedCalls).toBeFunction();
	expectTypeOf(optionalMethods).toBeFunction();
	expectTypeOf(migrationGuards).toBeFunction();
	expectTypeOf(statusValues).toBeFunction();
	expectTypeOf(stateReasons).toBeFunction();
});