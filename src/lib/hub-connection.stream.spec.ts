import type { HubConnection as NativeHubConnection, IStreamSubscriber } from "@microsoft/signalr";
import { lastValueFrom } from "rxjs";

import { HubConnection } from "./hub-connection";

describe("HubConnection - native stream disposal", () => {
	let connection: HubConnection<{ Updates: string }>;
	let native: NativeHubConnection;
	const streams: { observer: IStreamSubscriber<string>; dispose: ReturnType<typeof vi.fn> }[] = [];

	beforeEach(async () => {
		vi.useFakeTimers();
		streams.length = 0;
		connection = new HubConnection({
			key: "streams",
			endpointUri: "http://localhost/streams",
			configureSignalRHubConnection: hub => {
				native = hub;
				vi.spyOn(hub, "start").mockResolvedValue();
				vi.spyOn(hub, "stop").mockResolvedValue();
				vi.spyOn(hub, "send").mockResolvedValue();
				vi.spyOn(hub, "stream").mockImplementation(() => ({
					subscribe: observer => {
						const dispose = vi.fn();
						streams.push({ observer, dispose });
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
		subscription.unsubscribe();
		expect(streams[0].dispose).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(native.send).toHaveBeenCalledExactlyOnceWith("StreamUnsubscribe", "Updates", "first");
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