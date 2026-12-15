import type { HubConnection as NativeHubConnection } from "@microsoft/signalr";
import type { MockInstance } from "vitest";

import { HubConnectionFactory } from "./hub-connection.factory";
import type { HubConnectionOptions } from "./hub-connection.model";

describe("HubConnectionFactory", () => {
	let factory: HubConnectionFactory;
	const starts = new Map<string, MockInstance<NativeHubConnection["start"]>>();

	function heroHubOptions(key: string): HubConnectionOptions {
		return {
			key,
			endpointUri: `http://localhost/${key}`,
			configureSignalRHubConnection: hub => {
				starts.set(key, vi.spyOn(hub, "start").mockResolvedValue());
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

	it("should open every connection on connectAll", async () => {
		factory.create(heroHubOptions("heroes"), heroHubOptions("champions"));

		factory.connectAll();

		await vi.waitFor(() => {
			expect(factory.get("heroes").connectionState.status).toBe("connected");
			expect(factory.get("champions").connectionState.status).toBe("connected");
		});
		expect(starts.get("heroes")).toHaveBeenCalledOnce();
		expect(starts.get("champions")).toHaveBeenCalledOnce();
	});

	it("should close every connection on disconnectAll", async () => {
		factory.create(heroHubOptions("heroes"), heroHubOptions("champions"));
		factory.connectAll();
		await vi.waitFor(() => expect(factory.get("champions").connectionState.status).toBe("connected"));

		factory.disconnectAll();

		expect(factory.get("heroes").desiredStatus).toBe("disconnected");
		expect(factory.get("heroes").connectionState.status).toBe("disconnected");
		expect(factory.get("champions").connectionState.status).toBe("disconnected");
	});
});