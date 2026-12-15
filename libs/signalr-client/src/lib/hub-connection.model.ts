import type { HubConnection, IHttpConnectionOptions, IHubProtocol } from "@microsoft/signalr";

export const errorCodes = {
	retryLimitsReached: "error.retry-limits-reached",
};

/** What the app asked for: `connected` after `connect()`, `disconnected` after `disconnect()`. */
// oxlint-disable-next-line no-redeclare -- same-name value and type, like an enum
export const DesiredConnectionStatus = {
	disconnected: "disconnected",
	connected: "connected",
} as const;
export type DesiredConnectionStatus = (typeof DesiredConnectionStatus)[keyof typeof DesiredConnectionStatus];

// oxlint-disable-next-line no-redeclare -- same-name value and type, like an enum
export const ConnectionStatus = {
	disconnected: "disconnected",
	connecting: "connecting",
	connected: "connected",
} as const;
export type ConnectionStatus = (typeof ConnectionStatus)[keyof typeof ConnectionStatus];

/** @internal */
export type InternalConnectionStatus = "disconnected" | "ready" | "connected";

export interface ConnectionState {
	status: ConnectionStatus;
	reason?: string;
	data?: unknown;
}

export interface HubConnectionOptions {
	key: string;
	endpointUri: string;
	options?: ConnectionOptions;
	// todo: rename to getDefaultData or defaultDataFactory () => Record<string, string> | Promise<Record<string, string>>
	defaultData?: () => Record<string, string>;
	/** @internal */
	getData?: () => Record<string, string>;
	protocol?: IHubProtocol;
	/**
	 * Configures the SignalR Hub connection after it has been built (raw) in order to access/configure
	 * `serverTimeoutInMilliseconds`, `keepAliveIntervalInMilliseconds` etc...
	 */
	configureSignalRHubConnection?: (hubConnection: HubConnection) => void;
}

export interface ConnectionOptions extends IHttpConnectionOptions {
	/**
	 * Reconnect after a close without an error while the connection is still wanted.
	 * Uses the same retry strategy as error closes. Defaults to false.
	 */
	reconnectOnCleanClose?: boolean;
	retry?: ReconnectionStrategyOptions;
}

export interface ReconnectionStrategyOptions {
	/** Maximum retries for a failed start and for server closes; reset after connecting. */
	maximumAttempts?: number;
	/**
	 * Resumes automatic reconnection after start or close retries are exhausted.
	 * The duration starts when retries are exhausted unless a Date is provided.
	 * Supports number in MS or date. Defaults to 15 minutes.
	 */
	autoReconnectRecoverInterval?: number | Date;
	customStrategy?: (retryOptions: ReconnectionStrategyOptions, retryCount: number) => number;
	randomBackOffStrategy?: RandomStrategyOptions;
	randomStrategy?: RandomStrategyOptions;
	backOffStrategy?: BackOffStrategyOptions;
}

export interface RandomStrategyOptions {
	min: number;
	max: number;
	intervalMs: number;
}

export interface BackOffStrategyOptions {
	delayRetriesMs: number;
	maxDelayRetriesMs: number;
}