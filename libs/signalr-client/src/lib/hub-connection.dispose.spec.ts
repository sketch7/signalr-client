import * as signalr from "@microsoft/signalr";
import type { Mock, MockInstance } from "vitest";

import { HubConnection } from "./hub-connection";
import { MockSignalRHubConnectionBuilder, MockSignalRHubBackend } from "./testing";
import { createSUT, HeroHub } from "./testing/hub-connection.util";

// tslint:disable: no-consecutive-blank-lines
vi.mock("@microsoft/signalr");

describe("HubConnection - dispose Specs", () => {
	let SUT: HubConnection<HeroHub>;
	let mockConnBuilder: MockSignalRHubConnectionBuilder;
	let hubBackend: MockSignalRHubBackend;
	let hubStopSpy: MockInstance<() => Promise<void>>;

	beforeEach(() => {
		mockConnBuilder = new MockSignalRHubConnectionBuilder();
		(signalr.HubConnectionBuilder as unknown as Mock).mockImplementation(function () {
			return mockConnBuilder;
		});
	});

	describe("given a connected connection", () => {
		beforeEach(() => {
			SUT = createSUT();
			hubBackend = mockConnBuilder.getBackend();
			hubStopSpy = vi.spyOn(hubBackend.connection, "stop");
			return SUT.connect();
		});

		it("should close connection", () => {
			SUT.dispose();
			expect(hubStopSpy).toBeCalledTimes(1);
		});
	});

	describe("given a disconnected connection", () => {
		beforeEach(() => {
			SUT = createSUT();
			hubBackend = mockConnBuilder.getBackend();
			hubStopSpy = vi.spyOn(hubBackend.connection, "stop");
		});

		it("should dispose correctly", () => {
			const connStateComplete = vi.fn();
			SUT.connectionState$.subscribe({
				complete: connStateComplete,
			});
			SUT.dispose();
			expect(hubStopSpy).not.toBeCalled();
			expect(connStateComplete).toBeCalledTimes(1);
		});

		it("should reject connect after dispose without changing the desired status", async () => {
			SUT.dispose();

			await expect(SUT.connect()).rejects.toThrow("connection is disposed");
			expect(SUT.desiredStatus).toBe("disconnected");
			expect(SUT.connectionState).toEqual({ status: "disconnected" });
		});
	});
});