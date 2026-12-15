import { HttpTransportType } from "@microsoft/signalr";

import { HubConnection } from "./hub-connection";
import type { HubConnectionOptions } from "./hub-connection.model";
import type { HubDef, UntypedHub } from "./hub-definition";

export class HubConnectionFactory {
	private source = "HubConnectionFactory ::";
	// Store connections without an application contract; get() binds the caller's hub definition.
	private hubConnections: Record<string, HubConnection<HubDef>> = {};

	create(...connectionOptions: HubConnectionOptions[]): this {
		for (const connectionOption of connectionOptions) {
			if (!connectionOption.key) {
				throw new Error(`${this.source} create :: connection key not set`);
			}
			if (!connectionOption.endpointUri) {
				throw new Error(`${this.source} create :: connection endpointUri not set for ${connectionOption.key}`);
			}
			if (!connectionOption.options) {
				connectionOption.options = {
					transport: HttpTransportType.WebSockets,
				};
			} else if (!connectionOption.options.transport) {
				connectionOption.options.transport = HttpTransportType.WebSockets;
			}

			this.hubConnections[connectionOption.key] = new HubConnection<HubDef>(connectionOption);
		}
		return this;
	}

	get<THub extends HubDef = UntypedHub>(key: string): HubConnection<THub> {
		const hub = this.hubConnections[key];
		if (hub) {
			return hub;
		}
		throw new Error(`${this.source} get :: connection key not found '${key}'`);
	}

	remove(key: string): void {
		const hub = this.hubConnections[key];
		if (hub) {
			hub.dispose();
			delete this.hubConnections[key];
		}
	}

	/** Opens every connection; a start failure shows in each hub's `connectionState`. */
	connectAll(): void {
		for (const hub of Object.values(this.hubConnections)) {
			// connect() is cold; its retry-limit error is already reported through connectionState.
			hub.connect().subscribe({ error: () => undefined });
		}
	}

	/** Closes every connection and cancels pending retries. */
	disconnectAll(): void {
		for (const hub of Object.values(this.hubConnections)) {
			// The desired-status change does the work, so no subscriber is needed.
			hub.disconnect();
		}
	}
}