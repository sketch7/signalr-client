import { HttpTransportType } from "@microsoft/signalr";

import { HubConnection } from "./hub-connection";
import type { HubConnectionOptions } from "./hub-connection.model";
import type { HubDefinition, UntypedHub } from "./hub-definition";
import type { Dictionary } from "./utils/dictionary";

export class HubConnectionFactory {
	private source = "HubConnectionFactory ::";
	// Store connections without an application contract; get() binds the caller's hub definition.
	private hubConnections: Dictionary<HubConnection<HubDefinition>> = {};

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

			this.hubConnections[connectionOption.key] = new HubConnection<HubDefinition>(connectionOption);
		}
		return this;
	}

	get<THub extends HubDefinition = UntypedHub>(key: string): HubConnection<THub> {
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

	connectAll(): void {
		// oxlint-disable-next-line guard-for-in
		for (const hubKey in this.hubConnections) {
			const hub = this.hubConnections[hubKey];
			hub.connect();
		}
	}

	disconnectAll(): void {
		// oxlint-disable-next-line guard-for-in
		for (const hubKey in this.hubConnections) {
			const hub = this.hubConnections[hubKey];
			hub.disconnect();
		}
	}
}