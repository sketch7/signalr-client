import { type ILogger, LogLevel } from "@microsoft/signalr";

import { HubConnection } from "./hub-connection";

async function connectHeroHub(logger: ILogger | LogLevel | undefined) {
	let serverClose: (error?: Error) => void = () => undefined;
	const connection = new HubConnection({
		key: "heroes",
		endpointUri: "http://localhost/heroes",
		options: { logger },
		configureSignalRHubConnection: hub => {
			vi.spyOn(hub, "onclose").mockImplementation(callback => {
				serverClose = callback;
			});
			vi.spyOn(hub, "start").mockResolvedValue();
			vi.spyOn(hub, "stop").mockResolvedValue();
		},
	});
	await connection.connect();
	return { connection, serverClose };
}

describe("HubConnection - logging", () => {
	afterEach(() => vi.restoreAllMocks());

	it("should log closes through the ILogger in options.logger", async () => {
		const logger = { log: vi.fn<ILogger["log"]>() };
		const { connection, serverClose } = await connectHeroHub(logger);

		serverClose(new Error("Nexus destroyed"));
		serverClose();

		expect(logger.log).toHaveBeenCalledWith(LogLevel.Error, expect.stringContaining("session disconnected with errors"));
		expect(logger.log).toHaveBeenCalledWith(LogLevel.Error, expect.stringContaining("Nexus destroyed"));
		expect(logger.log).toHaveBeenCalledWith(LogLevel.Warning, "[heroes] HubConnection :: session disconnected");
		connection.dispose();
	});

	it("should route SignalR's hub-level logs to the ILogger in options.logger", async () => {
		const logger = { log: vi.fn<ILogger["log"]>() };
		const connection = new HubConnection({ key: "heroes", endpointUri: "http://127.0.0.1:1/heroes", options: { logger } });

		void connection.connect();

		await vi.waitFor(() => expect(logger.log).toHaveBeenCalledWith(LogLevel.Debug, "Starting HubConnection."));
		await connection.disconnect();
		connection.dispose();
	});

	it.each([
		{ name: "Information by default", logger: undefined, warns: true },
		{ name: "the LogLevel in options.logger", logger: LogLevel.Error, warns: false },
	])("should log to the console from $name", async ({ logger, warns }) => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const { connection, serverClose } = await connectHeroHub(logger);

		serverClose(new Error("Nexus destroyed"));
		serverClose();

		expect(error).toHaveBeenCalledWith(expect.stringContaining("Nexus destroyed"));
		expect(warn.mock.calls.some(([message]) => message === "[heroes] HubConnection :: session disconnected")).toBe(warns);
		connection.dispose();
	});
});