import { HttpTransportType } from "@microsoft/signalr";

import { HubConnection } from "./hub-connection";
import type { HubConnectionOptions } from "./hub-connection.model";
import type { HubDef, UntypedHub } from "./hub-definition";

export class HubConnectionFactory {
	readonly #source = "HubConnectionFactory ::";
	// Store connections without an application contract; get() binds the caller's hub definition.
	readonly #hubConnections: Record<string, HubConnection<HubDef>> = {};

	create(...connectionOptions: HubConnectionOptions[]): this {
		for (const connectionOption of connectionOptions) {
			if (!connectionOption.key) {
				throw new Error(`${this.#source} create :: connection key not set`);
			}
			if (!connectionOption.endpointUri) {
				throw new Error(`${this.#source} create :: connection endpointUri not set for ${connectionOption.key}`);
			}
			const options: HubConnectionOptions = {
				...connectionOption,
				options: { ...connectionOption.options, transport: connectionOption.options?.transport || HttpTransportType.WebSockets },
			};
			this.#hubConnections[connectionOption.key] = new HubConnection<HubDef>(options);
		}
		return this;
	}

	get<THub extends HubDef = UntypedHub>(key: string): HubConnection<THub> {
		const hub = this.#hubConnections[key];
		if (hub) {
			return hub;
		}
		throw new Error(`${this.#source} get :: connection key not found '${key}'`);
	}

	remove(key: string): void {
		const hub = this.#hubConnections[key];
		if (hub) {
			hub.dispose();
			delete this.#hubConnections[key];
		}
	}

	/**
	 * Connects every hub; resolves once all are connected, or rejects with the first failure.
	 * Fire-and-forget calls are safe: the rejection is marked handled, and each failure also shows in that hub's `connectionState`.
	 */
	connectAll(): Promise<void> {
		const all = Promise.all(Object.values(this.#hubConnections).map(hub => hub.connect())).then(() => undefined);
		all.catch(() => undefined);
		return all;
	}

	/** Disconnects every hub, cancelling pending retries; resolves once all are disconnected. */
	async disconnectAll(): Promise<void> {
		await Promise.all(Object.values(this.#hubConnections).map(hub => hub.disconnect()));
	}
}