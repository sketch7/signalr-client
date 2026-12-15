import { HttpTransportType, HubConnectionBuilder, type HubConnection as NativeHubConnection } from "@microsoft/signalr";
import type { MockInstance } from "vitest";

import { HubConnectionFactory } from "./hub-connection.factory";
import { errorCodes, type HubConnectionOptions } from "./hub-connection.model";

describe("HubConnectionFactory", () => {
	let factory: HubConnectionFactory;
	const starts = new Map<string, MockInstance<NativeHubConnection["start"]>>();

	function heroHubOptions(key: string, start: () => Promise<void> = () => Promise.resolve()): HubConnectionOptions {
		return {
			key,
			endpointUri: `http://localhost/${key}`,
			configureSignalRHubConnection: hub => {
				starts.set(key, vi.spyOn(hub, "start").mockImplementation(start));
				vi.spyOn(hub, "stop").mockResolvedValue();
			},
		};
	}

	beforeEach(() => {
		starts.clear();
		factory = new HubConnectionFactory();
	});

	afterEach(() => {
		factory.remove("heroes");
		factory.remove("champions");
		vi.restoreAllMocks();
	});

	it.each([
		{ name: "without connection options", options: undefined },
		{ name: "with connection options", options: Object.freeze({ withCredentials: false }) },
	])("should leave the caller's options untouched $name", ({ options }) => {
		const withUrl = vi.spyOn(HubConnectionBuilder.prototype, "withUrl");
		const heroes = Object.freeze({ key: "heroes", endpointUri: "http://localhost/heroes", options });

		factory.create(heroes);

		expect(heroes).toEqual({ key: "heroes", endpointUri: "http://localhost/heroes", options });
		expect(withUrl).toHaveBeenCalledExactlyOnceWith(
			"http://localhost/heroes",
			expect.objectContaining({ ...options, transport: HttpTransportType.WebSockets }),
		);
	});

	it("should resolve connectAll once every connection is open", async () => {
		factory.create(heroHubOptions("heroes"), heroHubOptions("champions"));

		await factory.connectAll();

		expect(factory.get("heroes").connectionState.status).toBe("connected");
		expect(factory.get("champions").connectionState.status).toBe("connected");
		expect(starts.get("heroes")).toHaveBeenCalledOnce();
		expect(starts.get("champions")).toHaveBeenCalledOnce();
	});

	describe("when a hub runs out of start retries", () => {
		const unhandledRejection = vi.fn();

		beforeEach(() => {
			process.on("unhandledRejection", unhandledRejection);
			factory.create(heroHubOptions("heroes"), {
				...heroHubOptions("champions", () => Promise.reject(new Error("Server unavailable"))),
				options: { retry: { maximumAttempts: 1, backOffStrategy: { delayRetriesMs: 1, maxDelayRetriesMs: 1 } } },
			});
		});

		afterEach(() => {
			process.off("unhandledRejection", unhandledRejection);
		});

		it("should reject connectAll with the retry-limit error", async () => {
			await expect(factory.connectAll()).rejects.toThrow(errorCodes.retryLimitsReached);

			expect(factory.get("heroes").connectionState.status).toBe("connected");
			expect(factory.get("champions").connectionState.reason).toBe(errorCodes.retryLimitsReached);
		});

		it("should not raise an unhandled rejection for a fire-and-forget connectAll", async () => {
			void factory.connectAll();

			await vi.waitFor(() => expect(factory.get("champions").connectionState.reason).toBe(errorCodes.retryLimitsReached));
			await new Promise(resolve => setImmediate(resolve));
			expect(unhandledRejection).not.toHaveBeenCalled();
		});
	});

	it("should resolve disconnectAll once every connection is closed", async () => {
		factory.create(heroHubOptions("heroes"), heroHubOptions("champions"));
		await factory.connectAll();

		await factory.disconnectAll();

		expect(factory.get("heroes").desiredStatus).toBe("disconnected");
		expect(factory.get("heroes").connectionState.status).toBe("disconnected");
		expect(factory.get("champions").connectionState.status).toBe("disconnected");
	});
});