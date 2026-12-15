import type { HubConnection as NativeHubConnection, IStreamSubscriber } from "@microsoft/signalr";
import { lastValueFrom } from "rxjs";
import type { MockInstance } from "vitest";

import { HubConnection } from "./hub-connection";

describe("HubConnection - native stream disposal", () => {
	let connection: HubConnection<{ Updates: string }>;
	let native: NativeHubConnection;
	let send: MockInstance<NativeHubConnection["send"]>;
	let serverClose: () => void;
	const streams: { connection: NativeHubConnection; observer: IStreamSubscriber<string>; dispose: ReturnType<typeof vi.fn> }[] = [];

	beforeEach(async () => {
		vi.useFakeTimers();
		streams.length = 0;
		connection = new HubConnection({
			key: "streams",
			endpointUri: "http://localhost/streams",
			configureSignalRHubConnection: hub => {
				native = hub;
				vi.spyOn(hub, "onclose").mockImplementation(callback => {
					serverClose = () => callback();
				});
				vi.spyOn(hub, "start").mockResolvedValue();
				vi.spyOn(hub, "stop").mockResolvedValue();
				send = vi.spyOn(hub, "send").mockResolvedValue();
				vi.spyOn(hub, "stream").mockImplementation(() => ({
					subscribe: observer => {
						const dispose = vi.fn();
						streams.push({ connection: hub, observer, dispose });
						return { dispose };
					},
				}));
			},
		});
		await lastValueFrom(connection.connect());
	});

	afterEach(() => {
		connection.dispose();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it("disposes the native subscription once and retains the legacy unsubscribe command", async () => {
		const subscription = connection.stream<string>("Updates", "first").subscribe();
		expect(streams).toHaveLength(1);
		subscription.unsubscribe();
		expect(streams[0].dispose).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(send).toHaveBeenCalledExactlyOnceWith("StreamUnsubscribe", "Updates", "first");
	});

	it("sends no legacy unsubscribe command when the stream is unsubscribed while disconnected", async () => {
		const subscription = connection.stream<string>("Updates").subscribe();
		serverClose();
		expect(connection.connectionState.status).toBe("disconnected");
		subscription.unsubscribe();
		await vi.advanceTimersByTimeAsync(1);
		expect(send).not.toHaveBeenCalled();
		expect(streams.at(-1)?.dispose).toHaveBeenCalledTimes(1);
	});

	it("disposes once when the server completes before the consumer unsubscribes", () => {
		const subscription = connection.stream<string>("Updates").subscribe();
		streams[0].observer.complete();
		expect(streams[0].dispose).toHaveBeenCalledTimes(1);
		subscription.unsubscribe();
		expect(streams[0].dispose).toHaveBeenCalledTimes(1);
	});

	it("disposes an errored native subscription before opening a retry", async () => {
		const next = vi.fn();
		const subscription = connection.stream<string>("Updates").subscribe(next);
		streams[0].observer.error(new Error("Stream failed"));
		expect(streams[0].dispose).toHaveBeenCalledTimes(1);
		expect(streams).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(streams).toHaveLength(2);
		expect(streams[1].dispose).not.toHaveBeenCalled();
		streams[1].observer.next("retry result");
		expect(next).toHaveBeenCalledExactlyOnceWith("retry result");
		subscription.unsubscribe();
	});

	it("disposes the old connection's native subscription when setData rebuilds it", async () => {
		const subscription = connection.stream<string>("Updates").subscribe();
		const original = streams[0];
		const previousConnection = native;
		connection.setData(() => ({ token: "updated" }));
		await vi.advanceTimersByTimeAsync(0);
		expect(native).not.toBe(previousConnection);
		expect(original.connection).toBe(previousConnection);
		expect(original.dispose).toHaveBeenCalledTimes(1);
		expect(streams.at(-1)?.connection).toBe(native);
		expect(streams.at(-1)?.dispose).not.toHaveBeenCalled();
		subscription.unsubscribe();
	});

	it("keeps simultaneous stream subscriptions independent", () => {
		const first = connection.stream<string>("Updates", "first").subscribe();
		const next = vi.fn();
		const second = connection.stream<string>("Updates", "second").subscribe(next);
		expect(streams).toHaveLength(2);
		first.unsubscribe();
		expect(streams[0].dispose).toHaveBeenCalledTimes(1);
		expect(streams[1].dispose).not.toHaveBeenCalled();
		streams[1].observer.next("still active");
		expect(next).toHaveBeenCalledExactlyOnceWith("still active");
		second.unsubscribe();
		expect(streams[0].dispose).toHaveBeenCalledTimes(1);
		expect(streams[1].dispose).toHaveBeenCalledTimes(1);
	});
});