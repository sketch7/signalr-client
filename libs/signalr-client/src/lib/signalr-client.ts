export { HubConnection } from "./hub-connection";
export { HubConnectionFactory } from "./hub-connection.factory";
export {
	ConnectionStatus,
	DesiredConnectionStatus,
	type ConnectionState,
	type HubConnectionOptions,
	type ConnectionOptions,
	type ReconnectionStrategyOptions,
	type RandomStrategyOptions,
	type BackOffStrategyOptions,
	errorCodes,
} from "./hub-connection.model";

export { VERSION } from "./version";
export type {
	HubDefinition,
	UntypedHub,
	HubEventName,
	HubEventArgs,
	HubEventResult,
	HubMethodName,
	HubMethodArgs,
	HubMethodResult,
	HubStreamName,
	HubStreamArgs,
	HubStreamResult,
} from "./hub-definition";