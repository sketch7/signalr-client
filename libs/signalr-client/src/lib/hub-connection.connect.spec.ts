import * as signalr from "@microsoft/signalr";
import { filter, firstValueFrom } from "rxjs";
import type { Mock, MockInstance } from "vitest";

import { HubConnection } from "./hub-connection";
import { ConnectionStatus, DesiredConnectionStatus, errorCodes } from "./hub-connection.model";
import { MockSignalRHubBackend, MockSignalRHubConnectionBuilder } from "./testing";
import { HeroHub, createSUT } from "./testing/hub-connection.util";

vi.mock("@microsoft/signalr");

describe("HubConnection - connect promise and abort", () => {
	let SUT: HubConnection<HeroHub>;
	let backend: MockSignalRHubBackend;
	let start: MockInstance<() => Promise<void>>;

	beforeEach(() => {
		const builder = new MockSignalRHubConnectionBuilder();
		(signalr.HubConnectionBuilder as unknown as Mock).mockImplementation(function () {
			return builder;
		});
		SUT = createSUT();
		backend = builder.getBackend();
		start = vi.spyOn(backend.connection, "start");
	});

	afterEach(() => {
		SUT.dispose();
		vi.useRealTimers();
	});

	function expectDisconnectedByUser(): void {
		expect(SUT.desiredStatus).toBe(DesiredConnectionStatus.disconnected);
		expect(SUT.connectionState).toEqual({ status: ConnectionStatus.disconnected });
	}

	it("should reject an already-aborted signal without connecting", async () => {
		const controller = new AbortController();
		controller.abort();

		await expect(SUT.connect({ signal: controller.signal })).rejects.toBe(controller.signal.reason);

		expect(start).not.toHaveBeenCalled();
		expectDisconnectedByUser();
	});

	it("should stop retries and reject with the reason when aborted during retries", async () => {
		vi.useFakeTimers();
		start.mockRejectedValue(new Error("Server unavailable"));
		const controller = new AbortController();
		const connected = SUT.connect({ signal: controller.signal });
		await vi.advanceTimersByTimeAsync(15);
		const startsBeforeAbort = start.mock.calls.length;
		expect(startsBeforeAbort).toBeGreaterThan(1);

		controller.abort("leaving page");

		await expect(connected).rejects.toBe("leaving page");
		await vi.advanceTimersByTimeAsync(1000);
		expect(start).toHaveBeenCalledTimes(startsBeforeAbort);
		expectDisconnectedByUser();
	});

	it("should not connect or reconnect after an abort during a pending start", async () => {
		vi.useFakeTimers();
		let resolveStart: () => void = () => undefined;
		start.mockReturnValue(new Promise<void>(resolve => (resolveStart = resolve)));
		const controller = new AbortController();
		const connected = SUT.connect({ signal: controller.signal });

		controller.abort();
		resolveStart();
		backend.disconnect(new Error("Late transport close"));
		await vi.advanceTimersByTimeAsync(1000);

		await expect(connected).rejects.toBe(controller.signal.reason);
		expect(start).toHaveBeenCalledOnce();
		expect(SUT.desiredStatus).toBe(DesiredConnectionStatus.disconnected);
		expect(SUT.connectionState.status).toBe(ConnectionStatus.disconnected);
	});

	it("should ignore an abort after connecting and release the listener", async () => {
		const controller = new AbortController();
		const removeListener = vi.spyOn(controller.signal, "removeEventListener");

		await SUT.connect({ signal: controller.signal });
		controller.abort();

		expect(removeListener).toHaveBeenCalledWith("abort", expect.any(Function));
		expect(SUT.desiredStatus).toBe(DesiredConnectionStatus.connected);
		expect(SUT.connectionState.status).toBe(ConnectionStatus.connected);
	});

	it("should reject with a TimeoutError for AbortSignal.timeout", async () => {
		start.mockReturnValue(new Promise(() => undefined));

		await expect(SUT.connect({ signal: AbortSignal.timeout(5) })).rejects.toMatchObject({ name: "TimeoutError" });

		expectDisconnectedByUser();
	});

	describe("unhandled rejections", () => {
		const unhandledRejection = vi.fn();

		beforeEach(() => {
			process.on("unhandledRejection", unhandledRejection);
		});

		afterEach(() => {
			process.off("unhandledRejection", unhandledRejection);
		});

		async function expectNoUnhandledRejection(): Promise<void> {
			await new Promise(resolve => setImmediate(resolve));
			expect(unhandledRejection).not.toHaveBeenCalled();
		}

		function untilRetriesRunOut(): Promise<unknown> {
			return firstValueFrom(SUT.connectionState$.pipe(filter(state => state.reason === errorCodes.retryLimitsReached)));
		}

		it("should not raise one for a fire-and-forget connect that runs out of retries", async () => {
			start.mockRejectedValue(new Error("Server unavailable"));

			void SUT.connect();
			await untilRetriesRunOut();

			await expectNoUnhandledRejection();
		});

		it("should not raise one for a fire-and-forget connect that is aborted", async () => {
			start.mockReturnValue(new Promise(() => undefined));

			void SUT.connect({ signal: AbortSignal.timeout(1) });
			await firstValueFrom(SUT.desiredStatus$.pipe(filter(status => status === DesiredConnectionStatus.disconnected)));

			await expectNoUnhandledRejection();
		});

		it("should not raise one for a fire-and-forget connect with an already-aborted signal", async () => {
			void SUT.connect({ signal: AbortSignal.abort() });

			await expectNoUnhandledRejection();
		});

		it("should not raise one when reconnects after a server close run out of retries", async () => {
			await SUT.connect();
			start.mockRejectedValue(new Error("Server unavailable"));

			backend.disconnect(new Error("Transport failed"));
			await untilRetriesRunOut();

			await expectNoUnhandledRejection();
		});
	});
});