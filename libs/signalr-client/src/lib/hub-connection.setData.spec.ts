import * as signalr from "@microsoft/signalr";
import { lastValueFrom, first, switchMap, tap, withLatestFrom } from "rxjs";
import type { Mock, MockInstance } from "vitest";

import { HubConnection } from "./hub-connection";
import { MockSignalRHubConnectionBuilder, MockSignalRHubBackend } from "./testing";
import { createSUT, HeroHub } from "./testing/hub-connection.util";

vi.mock("@microsoft/signalr");

describe("HubConnection - setData Specs", () => {
	let SUT: HubConnection<HeroHub>;
	let mockConnBuilder: MockSignalRHubConnectionBuilder;
	let hubBackend: MockSignalRHubBackend;
	let hubStartSpy: MockInstance<() => Promise<void>>;
	let hubStopSpy: MockInstance<() => Promise<void>>;
	let hubBuilderWithUrlSpy: MockInstance<MockSignalRHubConnectionBuilder["withUrl"]>;

	beforeEach(() => {
		mockConnBuilder = new MockSignalRHubConnectionBuilder();
		(signalr.HubConnectionBuilder as unknown as Mock).mockImplementation(function () {
			return mockConnBuilder;
		});
	});

	afterEach(() => {
		SUT.dispose();
	});

	describe("given a connected connection", () => {
		beforeEach(() => {
			SUT = createSUT();
			hubBackend = mockConnBuilder.getBackend();
			const connect$ = SUT.connect();
			hubStartSpy = vi.spyOn(hubBackend.connection, "start");
			hubStopSpy = vi.spyOn(hubBackend.connection, "stop");
			hubBuilderWithUrlSpy = vi.spyOn(mockConnBuilder, "withUrl");
			return connect$;
		});

		afterEach(() => {
			hubStartSpy.mockClear();
			hubStopSpy.mockClear();
		});

		it("should ignore data passed to connect while connected", async () => {
			await SUT.connect({ data: () => ({ hero: "rexxar" }) });

			expect(hubStartSpy).not.toBeCalled();
			expect(hubBuilderWithUrlSpy).not.toBeCalled();
		});

		describe("when data changes", () => {
			it("should reconnect with new data", () =>
				lastValueFrom(
					SUT.connectionState$.pipe(
						first(),
						tap(state => expect(state.status).toBe("connected")),
						tap(() =>
							SUT.setData(() => ({
								hero: "rexxar",
								power: "1337",
							})),
						),
						switchMap(() => SUT.connectionState$.pipe(first(x => x.status === "connected"))),
						tap(state => {
							expect(hubStartSpy).toBeCalledTimes(1);
							expect(hubStopSpy).toBeCalledTimes(1);
							expect(hubBuilderWithUrlSpy).toHaveBeenLastCalledWith("/hero?tenant=kowalski&power=1337&hero=rexxar", expect.any(Object));
							expect(state.status).toBe("connected");
						}),
						first(),
					),
				));
		});
	});

	describe("given a disconnected connection", () => {
		beforeEach(() => {
			SUT = createSUT();
			hubBackend = mockConnBuilder.getBackend();
			hubStartSpy = vi.spyOn(hubBackend.connection, "start");
			hubStopSpy = vi.spyOn(hubBackend.connection, "stop");
			hubBuilderWithUrlSpy = vi.spyOn(mockConnBuilder, "withUrl");
		});

		describe("when data changes", () => {
			it("should not connect", () =>
				lastValueFrom(
					SUT.connectionState$.pipe(
						first(),
						tap(() =>
							SUT.setData(() => ({
								hero: "rexxar",
								power: "1337",
							})),
						),
						withLatestFrom(SUT.connectionState$, (_x, y) => y),
						tap(state => {
							expect(hubStartSpy).not.toBeCalled();
							expect(hubStopSpy).not.toBeCalled();
							expect(state.status).toBe("disconnected");
						}),
					),
				));
		});
	});

	describe("given options passed to the constructor", () => {
		it("should leave the caller's options unchanged", () => {
			const options = { key: "hero", endpointUri: "/hero" };
			SUT = new HubConnection<HeroHub>(options);

			SUT.setData(() => ({ hero: "rexxar" }));

			expect(options).toEqual({ key: "hero", endpointUri: "/hero" });
		});
	});
});