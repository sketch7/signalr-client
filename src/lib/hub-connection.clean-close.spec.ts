import { lastValueFrom } from "rxjs";
import * as signalr from "@microsoft/signalr";
import type { Mock } from "vitest";

import { ConnectionOptions, ConnectionStatus, HubConnection } from "../index";
import { MockSignalRHubConnectionBuilder } from "./testing";

vi.mock("@microsoft/signalr");

describe("HubConnection - clean close", () => {

	let connection: HubConnection<unknown>;
	let builder: MockSignalRHubConnectionBuilder;

	function setup(options: ConnectionOptions = {}) {
		connection = new HubConnection({
			key: "auth",
			endpointUri: "/auth",
			options: {
				reconnectOnCleanClose: true,
				...options,
				retry: {
					backOffStrategy: { delayRetriesMs: 100, maxDelayRetriesMs: 300 },
					maximumAttempts: 3,
					autoReconnectRecoverInterval: 10000,
					...options.retry,
				},
			},
		});
		const backend = builder.getBackend();
		const start = vi.spyOn(backend.connection, "start");
		const withUrl = vi.spyOn(builder, "withUrl");
		return { backend, start, withUrl };
	}

	beforeEach(() => {
		vi.useFakeTimers();
		builder = new MockSignalRHubConnectionBuilder();
		(signalr.HubConnectionBuilder as unknown as Mock).mockImplementation(() => builder);
	});

	afterEach(() => {
		connection.dispose();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it("should reconnect a wanted hub with fresh data from the token factory", async () => {
		const { backend, start, withUrl } = setup();
		let token = "token-1";
		const tokenFactory = vi.fn(() => ({ token }));
		await lastValueFrom(connection.connect(tokenFactory));
		const initialFactoryCalls = tokenFactory.mock.calls.length;

		token = "token-2";
		backend.disconnect();
		expect(connection.connectionState).toEqual({ status: ConnectionStatus.disconnected });
		await vi.advanceTimersByTimeAsync(99);
		expect(start).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);

		expect(start).toHaveBeenCalledTimes(2);
		expect(tokenFactory).toHaveBeenCalledTimes(initialFactoryCalls + 1);
		expect(withUrl).toHaveBeenLastCalledWith("/auth?token=token-2", expect.any(Object));
		expect(connection.connectionState.status).toBe(ConnectionStatus.connected);
	});

	it("should invoke SignalR's accessTokenFactory again on reconnect", async () => {
		const actual = await vi.importActual<typeof signalr>("@microsoft/signalr");
		(signalr.HubConnectionBuilder as unknown as Mock).mockImplementation(() => new actual.HubConnectionBuilder());
		let token = "token-1";
		const accessTokenFactory = vi.fn(() => token);
		const negotiate = vi.fn<[signalr.HttpRequest], Promise<signalr.HttpResponse>>().mockResolvedValue(
			new actual.HttpResponse(200, "OK", JSON.stringify({
				connectionId: "auth",
				connectionToken: "auth",
				negotiateVersion: 1,
				availableTransports: [],
			})),
		);
		const httpClient = new class extends actual.HttpClient {

			send(request: signalr.HttpRequest): Promise<signalr.HttpResponse> {
				return negotiate(request);
			}

		}();
		const transport: signalr.ITransport = {
			onreceive: null,
			onclose: null,
			connect: vi.fn().mockResolvedValue(undefined),
			send: async data => {
				if (typeof data === "string" && data.includes("\"protocol\"")) {
					transport.onreceive?.("{}\u001e"); // Complete the real SignalR handshake.
				}
			},
			stop: async () => transport.onclose?.(),
		};
		connection = new HubConnection({
			key: "auth",
			endpointUri: "http://localhost/auth",
			options: {
				reconnectOnCleanClose: true,
				accessTokenFactory,
				httpClient,
				transport,
				logger: actual.LogLevel.None,
				retry: { customStrategy: () => 100 },
			},
		});
		await lastValueFrom(connection.connect());
		expect(accessTokenFactory).toHaveBeenCalledTimes(1);
		expect(negotiate.mock.lastCall?.[0].headers?.Authorization).toBe("Bearer token-1");

		token = "token-2";
		transport.onclose?.();
		await vi.advanceTimersByTimeAsync(100);

		expect(accessTokenFactory).toHaveBeenCalledTimes(2);
		expect(negotiate.mock.lastCall?.[0].headers?.Authorization).toBe("Bearer token-2");
		expect(connection.connectionState.status).toBe(ConnectionStatus.connected);
	});

	it.each([undefined, false])("should leave a clean close disconnected when the option is %s", async enabled => {
		const { backend, start } = setup({ reconnectOnCleanClose: enabled });
		await lastValueFrom(connection.connect());

		backend.disconnect();
		await vi.advanceTimersByTimeAsync(20000);

		expect(start).toHaveBeenCalledTimes(1);
		expect(connection.connectionState.status).toBe(ConnectionStatus.disconnected);
	});

	it("should not connect before the app asks for a connection", async () => {
		const { backend, start } = setup();

		backend.disconnect();
		await vi.advanceTimersByTimeAsync(20000);

		expect(start).not.toHaveBeenCalled();
	});

	it("should not reconnect after a user disconnect, including a late close callback", async () => {
		const { backend, start } = setup();
		await lastValueFrom(connection.connect());

		await lastValueFrom(connection.disconnect());
		backend.disconnect();
		await vi.advanceTimersByTimeAsync(20000);

		expect(start).toHaveBeenCalledTimes(1);
		expect(connection.connectionState.status).toBe(ConnectionStatus.disconnected);
	});

	it("should cancel a pending reconnect when the user disconnects", async () => {
		const { backend, start } = setup();
		await lastValueFrom(connection.connect());

		backend.disconnect();
		await lastValueFrom(connection.disconnect());
		await vi.advanceTimersByTimeAsync(20000);

		expect(start).toHaveBeenCalledTimes(1);
		expect(connection.connectionState.status).toBe(ConnectionStatus.disconnected);
	});

	it("should cancel a pending reconnect when disposed", async () => {
		const { backend, start } = setup();
		await lastValueFrom(connection.connect());

		backend.disconnect();
		connection.dispose();
		await vi.advanceTimersByTimeAsync(20000);

		expect(start).toHaveBeenCalledTimes(1);
	});

	it.each([undefined, true])("should keep reconnecting error closes when the option is %s", async enabled => {
		const { backend, start } = setup({ reconnectOnCleanClose: enabled });
		await lastValueFrom(connection.connect());

		backend.disconnect(new Error("Transport failed"));
		expect(connection.connectionState.reason).toBe("error");
		await vi.advanceTimersByTimeAsync(100);

		expect(start).toHaveBeenCalledTimes(2);
		expect(connection.connectionState.status).toBe(ConnectionStatus.connected);
	});

	it("should share backoff and the maximum attempt budget between clean and error closes", async () => {
		const { backend, start } = setup();
		await lastValueFrom(connection.connect());

		for (const [index, delayMs] of [100, 200, 300].entries()) {
			backend.disconnect(index === 1 ? new Error("Transport failed") : undefined);
			await vi.advanceTimersByTimeAsync(delayMs - 1);
			expect(start).toHaveBeenCalledTimes(index + 1);
			await vi.advanceTimersByTimeAsync(1);
			expect(start).toHaveBeenCalledTimes(index + 2);
		}
		backend.disconnect();
		await vi.advanceTimersByTimeAsync(1000);

		expect(start).toHaveBeenCalledTimes(4);
		expect(connection.connectionState.status).toBe(ConnectionStatus.disconnected);
	});

	it("should give up when starts fail after a clean close", async () => {
		const { backend, start } = setup();
		await lastValueFrom(connection.connect());
		start.mockRejectedValue(new Error("Server unavailable"));

		backend.disconnect();
		await vi.advanceTimersByTimeAsync(2000);

		// One initial connection, then a reconnect start plus three start retries.
		expect(start).toHaveBeenCalledTimes(5);
		await vi.advanceTimersByTimeAsync(2000);
		expect(start).toHaveBeenCalledTimes(5);
	});

	it("should recover after the existing recovery interval when attempts are exhausted", async () => {
		const { backend, start } = setup({ retry: { maximumAttempts: 1 } });
		await lastValueFrom(connection.connect());
		backend.disconnect();
		await vi.advanceTimersByTimeAsync(100);
		backend.disconnect();

		await vi.advanceTimersByTimeAsync(9999);
		expect(start).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(101);

		expect(start).toHaveBeenCalledTimes(3);
		expect(connection.connectionState.status).toBe(ConnectionStatus.connected);
	});

	it("should not recover exhausted attempts after a user disconnect", async () => {
		const { backend, start } = setup({ retry: { maximumAttempts: 1 } });
		await lastValueFrom(connection.connect());
		backend.disconnect();
		await vi.advanceTimersByTimeAsync(100);
		backend.disconnect();

		await lastValueFrom(connection.disconnect());
		await vi.advanceTimersByTimeAsync(20000);

		expect(start).toHaveBeenCalledTimes(2);
		expect(connection.connectionState.status).toBe(ConnectionStatus.disconnected);
	});

	it("should rebuild once when setData stops a wanted connection, even with no retry delay", async () => {
		const { start, withUrl } = setup({ retry: { customStrategy: () => 0 } });
		await lastValueFrom(connection.connect());
		const tokenFactory = vi.fn(() => ({ token: "token-2" }));

		connection.setData(tokenFactory);
		await vi.advanceTimersByTimeAsync(1000);

		expect(start).toHaveBeenCalledTimes(2);
		expect(tokenFactory).toHaveBeenCalledTimes(1);
		expect(withUrl).toHaveBeenLastCalledWith("/auth?token=token-2", expect.any(Object));
		expect(connection.connectionState.status).toBe(ConnectionStatus.connected);
	});

});
