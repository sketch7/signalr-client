import type { HubConnection, IHttpConnectionOptions, IHubProtocol } from "@microsoft/signalr";

export const errorCodes = {
	retryLimitsReached: "error.retry-limits-reached",
} as const;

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

/**
 * Connection status with an optional reason; narrow `data` by checking `reason`.
 *
 * @example
 * ```ts
 * hub.connectionState$.subscribe(state => {
 *   if (state.reason === "reconnecting") {
 *     console.log(state.data.retryCount, state.data.nextRetryMs);
 *   }
 * });
 * ```
 */
export type ConnectionState = ConnectionStatusState | ConnectionErrorState | ConnectionReconnectingState | ConnectionRetryLimitsReachedState;

/** Reasons a `ConnectionState` can carry. */
export type ConnectionStateReason = NonNullable<ConnectionState["reason"]>;

interface ConnectionStatusState {
	status: ConnectionStatus;
	reason?: undefined;
	data?: undefined;
}

/** The connection closed with an error. */
interface ConnectionErrorState {
	status: typeof ConnectionStatus.disconnected;
	reason: "error";
	data: { name: string; message: string };
}

/** A start or close retry is scheduled. */
interface ConnectionReconnectingState {
	status: typeof ConnectionStatus.connecting;
	reason: "reconnecting";
	data: { retryCount: number; maximumAttempts: number | undefined; nextRetryMs: number };
}

/** Retries ran out; they resume after `autoReconnectRecoverInterval`. */
interface ConnectionRetryLimitsReachedState {
	status: typeof ConnectionStatus.disconnected;
	reason: typeof errorCodes.retryLimitsReached;
	data?: undefined;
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

/** Options for `HubConnection.connect`. */
export interface ConnectOptions {
	/** Sets the query-string data for this and later connections, like `setData`. */
	data?: () => Record<string, string>;
	/** Cancels the connect: aborting acts like `disconnect()` and rejects with `signal.reason`. */
	signal?: AbortSignal;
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