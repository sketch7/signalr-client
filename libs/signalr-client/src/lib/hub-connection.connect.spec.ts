import * as signalr from "@microsoft/signalr";
import { filter, firstValueFrom } from "rxjs";
import type { Mock, MockInstance } from "vitest";

import { HubConnection } from "./hub-connection";
import { errorCodes } from "./hub-connection.model";
import { MockSignalRHubBackend, MockSignalRHubConnectionBuilder } from "./testing";
import { HeroHub, createSUT } from "./testing/hub-connection.util";

vi.mock("@microsoft/signalr");

describe("HubConnection - connect promise", () => {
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

		it("should not raise one when reconnects after a server close run out of retries", async () => {
			await SUT.connect();
			start.mockRejectedValue(new Error("Server unavailable"));

			backend.disconnect(new Error("Transport failed"));
			await untilRetriesRunOut();

			await expectNoUnhandledRejection();
		});
	});
});