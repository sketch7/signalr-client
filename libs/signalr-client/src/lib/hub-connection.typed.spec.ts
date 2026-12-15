import type { HubConnection as NativeHubConnection } from "@microsoft/signalr";
import { lastValueFrom } from "rxjs";
import type { MockInstance } from "vitest";

import { HubConnection } from "./hub-connection";

interface Hero {
	id: string;
	name: string;
}
interface HeroHub {
	events: {
		HeroChanged(hero: Hero, revision: number): void;
		Ready(): void;
	};
	methods: {
		GetHero(id: string): Promise<Hero>;
		ChangeGroups(groups: string[]): void;
	};
}

describe("HubConnection - typed hubs", () => {
	let connection: HubConnection<HeroHub>;
	let native: NativeHubConnection;
	let off: MockInstance<NativeHubConnection["off"]>;
	const handlers = new Map<string, (...args: unknown[]) => void>();

	beforeEach(async () => {
		handlers.clear();
		connection = new HubConnection<HeroHub>({
			key: "typed",
			endpointUri: "http://localhost/typed",
			configureSignalRHubConnection: hub => {
				native = hub;
				vi.spyOn(hub, "start").mockResolvedValue();
				vi.spyOn(hub, "stop").mockResolvedValue();
				vi.spyOn(hub, "on").mockImplementation((name, handler) => {
					handlers.set(name, handler);
				});
				off = vi.spyOn(hub, "off").mockImplementation(name => {
					handlers.delete(name);
				});
			},
		});
		await lastValueFrom(connection.connect());
	});

	afterEach(() => {
		connection.dispose();
		vi.restoreAllMocks();
	});

	it("forwards only the first event argument and unregisters the same handler", () => {
		const next = vi.fn();
		const hero = { id: "1", name: "hero" };
		const subscription = connection.on("HeroChanged").subscribe(next);
		const handler = handlers.get("HeroChanged")!;
		handler(hero, 42);
		expect(next).toHaveBeenCalledExactlyOnceWith(hero);
		subscription.unsubscribe();
		expect(off).toHaveBeenCalledExactlyOnceWith("HeroChanged", handler);
	});

	it("emits undefined for a zero-argument event", () => {
		const next = vi.fn();
		const subscription = connection.on("Ready").subscribe(next);
		handlers.get("Ready")!();
		expect(next).toHaveBeenCalledExactlyOnceWith(undefined);
		subscription.unsubscribe();
	});

	it("passes method arguments to SignalR and emits the resolved invocation result", async () => {
		const hero = { id: "1", name: "hero" };
		const invoke = vi.spyOn(native, "invoke").mockResolvedValue(hero);
		const send = vi.spyOn(native, "send").mockResolvedValue();
		expect(await lastValueFrom(connection.invoke("GetHero", "1"))).toBe(hero);
		expect(invoke).toHaveBeenCalledExactlyOnceWith("GetHero", "1");
		await lastValueFrom(connection.send("ChangeGroups", ["heroes"]));
		expect(send).toHaveBeenCalledExactlyOnceWith("ChangeGroups", ["heroes"]);
	});

	it.each(["send", "invoke"] as const)("should not call %s before subscribe and call it again per subscription", async method => {
		const native$ = vi.spyOn(native, method).mockResolvedValue(undefined);
		const call$ = method === "send" ? connection.send("ChangeGroups", ["heroes"]) : connection.invoke("ChangeGroups", ["heroes"]);
		expect(native$).not.toHaveBeenCalled();

		await lastValueFrom(call$);
		await lastValueFrom(call$);

		expect(native$).toHaveBeenCalledTimes(2);
	});
});