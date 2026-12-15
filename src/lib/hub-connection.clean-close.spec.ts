import * as signalr from "@microsoft/signalr";
import { lastValueFrom, tap } from "rxjs";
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
		(signalr.HubConnectionBuilder as unknown as Mock).mockImplementation(function () {
			return builder;
		});
	});

	afterEach(() => {
		connection.dispose();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it("should reconnect a wanted hub with fresh data from the query-data factory", async () => {
		const { backend, start, withUrl } = setup();
		let token = "token-1";
		const queryDataFactory = vi.fn(() => ({ token }));
		await lastValueFrom(connection.connect(queryDataFactory));
		const initialFactoryCalls = queryDataFactory.mock.calls.length;

		token = "token-2";
		backend.disconnect();
		expect(connection.connectionState).toEqual({ status: ConnectionStatus.disconnected });
		await vi.advanceTimersByTimeAsync(99);
		expect(start).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);

		expect(start).toHaveBeenCalledTimes(2);
		expect(queryDataFactory).toHaveBeenCalledTimes(initialFactoryCalls + 1);
		expect(withUrl).toHaveBeenLastCalledWith("/auth?token=token-2", expect.any(Object));
		expect(connection.connectionState.status).toBe(ConnectionStatus.connected);
	});

	it("should invoke SignalR's accessTokenFactory again on reconnect", async () => {
		const actual = await vi.importActual<typeof signalr>("@microsoft/signalr");
		(signalr.HubConnectionBuilder as unknown as Mock).mockImplementation(function () {
			return new actual.HubConnectionBuilder();
		});
		let token = "token-1";
		const accessTokenFactory = vi.fn(() => token);
		const negotiate = vi.fn<(request: signalr.HttpRequest) => Promise<signalr.HttpResponse>>().mockResolvedValue(
			new actual.HttpResponse(
				200,
				"OK",
				JSON.stringify({
					connectionId: "auth",
					connectionToken: "auth",
					negotiateVersion: 1,
					availableTransports: [],
				}),
			),
		);
		const httpClient = new (class extends actual.HttpClient {
			send(request: signalr.HttpRequest): Promise<signalr.HttpResponse> {
				return negotiate(request);
			}
		})();
		const transport: signalr.ITransport = {
			onreceive: null,
			onclose: null,
			connect: vi.fn().mockResolvedValue(undefined),
			send: async data => {
				if (typeof data === "string" && data.includes('"protocol"')) {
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

	it.each([undefined, new Error("Transport failed")])(
		"should reset backoff and attempts after each successful reconnect with close error %s",
		async error => {
			const { backend, start } = setup();
			await lastValueFrom(connection.connect());
			const connect = connection.connect.bind(connection);
			const reconnected = vi.fn();
			vi.spyOn(connection, "connect").mockImplementation(data => connect(data).pipe(tap({ complete: reconnected })));

			for (let index = 0; index < 4; index++) {
				backend.disconnect(error);
				await vi.advanceTimersByTimeAsync(99);
				expect(start).toHaveBeenCalledTimes(index + 1);
				await vi.advanceTimersByTimeAsync(1);
				expect(start).toHaveBeenCalledTimes(index + 2);
				expect(reconnected).toHaveBeenCalledTimes(index + 1);
				expect(connection.connectionState.status).toBe(ConnectionStatus.connected);
			}
		},
	);

	it.each([undefined, new Error("Transport failed")])("should recover exhausted start retries after a server close with error %s", async error => {
		const { backend, start } = setup();
		await lastValueFrom(connection.connect());
		start.mockRejectedValue(new Error("Server unavailable"));

		backend.disconnect(error);
		// Close backoff (100 ms), then three start retries (100 + 200 + 300 ms).
		await vi.advanceTimersByTimeAsync(700);
		expect(start).toHaveBeenCalledTimes(5);
		expect(connection.connectionState.status).toBe(ConnectionStatus.disconnected);

		await vi.advanceTimersByTimeAsync(9999);
		expect(start).toHaveBeenCalledTimes(5);
		start.mockResolvedValue(undefined);
		await vi.advanceTimersByTimeAsync(101);

		expect(start).toHaveBeenCalledTimes(6);
		expect(connection.connectionState.status).toBe(ConnectionStatus.connected);
	});

	it("should recover after close callbacks exhaust the close retry budget", async () => {
		const { backend, start } = setup();
		await lastValueFrom(connection.connect());

		for (let index = 0; index < 4; index++) {
			backend.disconnect(index === 1 ? new Error("Transport failed") : undefined);
		}
		expect(connection.connectionState.status).toBe(ConnectionStatus.disconnected);
		await vi.advanceTimersByTimeAsync(9999);
		expect(start).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(101);

		expect(start).toHaveBeenCalledTimes(2);
		expect(connection.connectionState.status).toBe(ConnectionStatus.connected);
	});

	it.each(["pending", "exhausted"])("should cancel %s retries when the user disconnects", async phase => {
		const { backend, start } = setup();
		await lastValueFrom(connection.connect());
		start.mockRejectedValue(new Error("Server unavailable"));
		backend.disconnect();
		if (phase === "exhausted") {
			await vi.advanceTimersByTimeAsync(700);
		}
		const startsBeforeDisconnect = start.mock.calls.length;

		await lastValueFrom(connection.disconnect());
		backend.disconnect(); // A late callback must not restore connection intent.
		await vi.advanceTimersByTimeAsync(20000);

		expect(start).toHaveBeenCalledTimes(startsBeforeDisconnect);
		expect(connection.connectionState.status).toBe(ConnectionStatus.disconnected);
	});

	it("should use new data when setData runs during a pending clean-close retry", async () => {
		const { backend, start, withUrl } = setup();
		await lastValueFrom(connection.connect());
		backend.disconnect();
		await vi.advanceTimersByTimeAsync(50);

		connection.setData(() => ({ token: "token-2" }));
		await vi.advanceTimersByTimeAsync(20000);

		expect(start).toHaveBeenCalledTimes(2);
		expect(withUrl).toHaveBeenLastCalledWith("/auth?token=token-2", expect.any(Object));
		expect(connection.connectionState.status).toBe(ConnectionStatus.connected);
	});

	it("should finish the running reconnect when a second clean close arrives", async () => {
		const { backend, start } = setup();
		await lastValueFrom(connection.connect());
		let finishStart!: () => void;
		start.mockImplementationOnce(
			() =>
				new Promise<void>(resolve => {
					finishStart = resolve;
				}),
		);
		backend.disconnect();
		await vi.advanceTimersByTimeAsync(100);
		expect(start).toHaveBeenCalledTimes(2);

		backend.disconnect();
		await vi.advanceTimersByTimeAsync(300);
		finishStart();
		await vi.advanceTimersByTimeAsync(20000);

		expect(start).toHaveBeenCalledTimes(2);
		expect(connection.connectionState.status).toBe(ConnectionStatus.connected);
	});

	it("should rebuild once when setData stops a wanted connection, even with no retry delay", async () => {
		const { start, withUrl } = setup({ retry: { customStrategy: () => 0 } });
		await lastValueFrom(connection.connect());
		const queryDataFactory = vi.fn(() => ({ token: "token-2" }));

		connection.setData(queryDataFactory);
		await vi.advanceTimersByTimeAsync(1000);

		expect(start).toHaveBeenCalledTimes(2);
		expect(queryDataFactory).toHaveBeenCalledTimes(1);
		expect(withUrl).toHaveBeenLastCalledWith("/auth?token=token-2", expect.any(Object));
		expect(connection.connectionState.status).toBe(ConnectionStatus.connected);
	});
});