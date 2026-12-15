import { type ILogger, LogLevel } from "@microsoft/signalr";

/**
 * Resolves `options.logger` the way SignalR does: an ILogger is used as is, a LogLevel logs to the console
 * from that level, and no value means Information, SignalR's own default.
 */
// shortcut: SignalR keeps its ConsoleLogger/createLogger private, so this mirrors them; use theirs if exported.
export function createLogger(logger: ILogger | LogLevel = LogLevel.Information): ILogger {
	if (typeof logger === "object") {
		return logger;
	}
	return {
		log: (level, message) => {
			if (level < logger) {
				return;
			}
			if (level >= LogLevel.Error) {
				console.error(message);
			} else if (level === LogLevel.Warning) {
				console.warn(message);
			} else if (level === LogLevel.Information) {
				console.info(message);
			} else {
				console.debug(message);
			}
		},
	};
}