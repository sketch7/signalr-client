import type { HubConnection as NativeHubConnection } from "@microsoft/signalr";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { HubConnection } from "./hub-connection";
import type { ConnectionState } from "./hub-connection.model";

describe("HubConnection - stale native connections", () => {
	describe("given a start stuck in negotiate (real SignalR)", () => {
		let server: Server;
		let hub: HubConnection;
		let natives: NativeHubConnection[];

		beforeEach(async () => {
			// Never answers, so the first native start() hangs in negotiate and its stop() waits for the HTTP timeout.
			server = createServer(() => undefined);
			await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
			natives = [];
			hub = new HubConnection({
				key: "stuck",
				endpointUri: `http://127.0.0.1:${(server.address() as AddressInfo).port}/hub`,
				options: {
					timeout: 200,
					logger: { log: () => undefined },
					retry: { maximumAttempts: 2, backOffStrategy: { delayRetriesMs: 10, maxDelayRetriesMs: 10 } },
				},
				configureSignalRHubConnection: native => {
					natives.push(native);
					if (natives.length > 1) {
						vi.spyOn(native, "start").mockResolvedValue();
						vi.spyOn(native, "stop").mockResolvedValue();
					}
				},
			});
		});

		afterEach(async () => {
			hub.dispose();
			// Let the stale stop settle on its HTTP timeout before closing the server.
			await new Promise(resolve => setTimeout(resolve, 250));
			server.closeAllConnections();
			server.close();
		});

		it.each([
			{
				name: "an aborted connect",
				cancel: async () => {
					const controller = new AbortController();
					const connecting = hub.connect({ signal: controller.signal });
					await new Promise(resolve => setTimeout(resolve, 20));
					controller.abort("timeout");
					await connecting.catch(() => undefined);
					await hub.disconnect();
				},
			},
			{
				name: "a disconnect during connect",
				cancel: async () => {
					const connecting = hub.connect();
					await new Promise(resolve => setTimeout(resolve, 20));
					await hub.disconnect();
					await connecting;
				},
			},
		])("should connect on the first attempt with a fresh connection after $name", async ({ cancel }) => {
			await cancel();
			const states: ConnectionState[] = [];
			hub.connectionState$.subscribe(state => states.push(state));

			await hub.connect();

			expect(natives).toHaveLength(2);
			expect(states.some(state => state.reason === "reconnecting")).toBe(false);
			expect(hub.connectionState).toEqual({ status: "connected" });
		});
	});

	describe("given a connection replaced by setData", () => {
		it("should ignore a late close from the replaced connection", async () => {
			const closes: ((error?: Error) => void)[] = [];
			const starts: unknown[] = [];
			const hub = new HubConnection({
				key: "replaced",
				endpointUri: "http://localhost/replaced",
				configureSignalRHubConnection: native => {
					vi.spyOn(native, "onclose").mockImplementation(callback => void closes.push(callback));
					vi.spyOn(native, "start").mockImplementation(() => Promise.resolve(void starts.push(native)));
					vi.spyOn(native, "stop").mockResolvedValue();
				},
			});
			await hub.connect();
			hub.setData(() => ({ tenant: "acme" }));
			await vi.waitFor(() => expect(starts).toHaveLength(2));

			closes[0](new Error("Late transport close"));

			expect(hub.connectionState).toEqual({ status: "connected" });
			expect(starts).toHaveLength(2);
			hub.dispose();
		});
	});
});