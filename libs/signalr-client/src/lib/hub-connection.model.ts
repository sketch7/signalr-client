import type { HubConnection, IHttpConnectionOptions, IHubProtocol } from "@microsoft/signalr";

import type { Dictionary } from "./utils/dictionary";

export const errorCodes = {
	retryLimitsReached: "error.retry-limits-reached",
};

export enum DesiredConnectionStatus {
	disconnected = "disconnected",
	connected = "connected",
}

export enum ConnectionStatus {
	disconnected = "disconnected",
	connecting = "connecting",
	connected = "connected",
}

export enum InternalConnectionStatus {
	disconnected = "disconnected",
	ready = "ready",
	connected = "connected",
}

export interface ConnectionState {
	status: ConnectionStatus;
	reason?: string;
	data?: unknown;
}

export interface HubConnectionOptions {
	key: string;
	endpointUri: string;
	options?: ConnectionOptions;
	// todo: rename to getDefaultData or defaultDataFactory () => Dictionary<string> | Promise<Dictionary<string>>
	defaultData?: () => Dictionary<string>;
	/** @internal */
	getData?: () => Dictionary<string>;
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