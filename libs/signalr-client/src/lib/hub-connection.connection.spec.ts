import * as signalr from "@microsoft/signalr";
import { firstValueFrom, lastValueFrom, first, switchMap, tap, skip } from "rxjs";
import type { Mock, MockInstance } from "vitest";

import { HubConnection } from "./hub-connection";
import { ConnectionStatus, DesiredConnectionStatus, errorCodes } from "./hub-connection.model";
import { MockSignalRHubConnectionBuilder, MockSignalRHubBackend } from "./testing";
import { AUTO_RECONNECT_RECOVER_INTERVAL, HeroHub, createSUT } from "./testing/hub-connection.util";

function promiseDelayResolve(ms: number) {
	return new Promise<void>(r => setTimeout(r, ms));
}
function promiseDelayReject(ms: number, reason?: unknown) {
	return new Promise<void>((_, reject) => setTimeout(() => reject(reason), ms));
}
vi.mock("@microsoft/signalr");

describe("HubConnection Specs", () => {
	let SUT: HubConnection<HeroHub>;
	let mockConnBuilder: MockSignalRHubConnectionBuilder;
	let hubBackend: MockSignalRHubBackend;
	let hubStartSpy: MockInstance<() => Promise<void>>;
	let hubStopSpy: MockInstance<() => Promise<void>>;

	beforeEach(() => {
		mockConnBuilder = new MockSignalRHubConnectionBuilder();
		(signalr.HubConnectionBuilder as unknown as Mock).mockImplementation(function () {
			return mockConnBuilder;
		});
	});

	describe("Connection Specs", () => {
		describe("given a disconnected connection", () => {
			beforeEach(() => {
				SUT = createSUT();
				hubBackend = mockConnBuilder.getBackend();
				hubStartSpy = vi.spyOn(hubBackend.connection, "start");
				hubStopSpy = vi.spyOn(hubBackend.connection, "stop");
			});

			afterEach(() => {
				SUT.dispose();
			});

			describe("when connect is invoked", () => {
				describe("and connected successfully", () => {
					it("should resolve once connected", async () => {
						await SUT.connect();

						expect(SUT.connectionState.status).toBe(ConnectionStatus.connected);
					});

					it("should resolve at once when already connected", async () => {
						await SUT.connect();

						await SUT.connect();

						expect(hubStartSpy).toHaveBeenCalledTimes(1);
					});
				});

				it("should follow the desired status from connect to disconnect", async () => {
					expect(SUT.desiredStatus).toBe(DesiredConnectionStatus.disconnected);

					await SUT.connect();
					expect(SUT.desiredStatus).toBe(DesiredConnectionStatus.connected);

					await SUT.disconnect();
					expect(SUT.desiredStatus).toBe(DesiredConnectionStatus.disconnected);
					expect(SUT.connectionState.status).toBe(ConnectionStatus.disconnected);
				});

				describe("and invoked again concurrently", () => {
					beforeEach(() => {
						hubStartSpy.mockReturnValue(promiseDelayResolve(5));
						hubStopSpy.mockReturnValue(promiseDelayResolve(5));
					});

					it("should connect once and resolve both once connected", async () => {
						const firstConnect = SUT.connect();
						const second = SUT.connect();

						await second;
						expect(SUT.connectionState.status).toBe(ConnectionStatus.connected);
						await firstConnect;
						expect(hubStartSpy).toHaveBeenCalledTimes(1);
					});
				});

				describe("and while connecting disconnect was invoked", () => {
					beforeEach(() => {
						hubStartSpy.mockReturnValue(promiseDelayResolve(5));
						hubStopSpy.mockReturnValue(promiseDelayResolve(5));
					});

					describe("and connects successfully", () => {
						// connect -> WHILE CONNECTING -> disconnect
						it("should resolve the cancelled connect and stay disconnected", async () => {
							const connected = SUT.connect();
							await SUT.disconnect();

							await connected;
							await promiseDelayResolve(10); // let the in-flight start finish

							expect(hubStartSpy).toHaveBeenCalledTimes(1);
							expect(hubStopSpy).toHaveBeenCalledTimes(1);
							expect(SUT.connectionState.status).toBe(ConnectionStatus.disconnected);
						});

						describe("and connects with different data", () => {
							// connect -> WHILE CONNECTING -> disconnect -> connect with different data
							it("should have status connected", async () => {
								const cancelled = SUT.connect();
								await SUT.disconnect();
								await promiseDelayResolve(2); // ensure start is in flight

								await SUT.connect({ data: () => ({ second: "true" }) });
								await cancelled;

								expect(hubStartSpy).toHaveBeenCalledTimes(2);
								expect(hubStopSpy).toHaveBeenCalledTimes(1);
								expect(SUT.connectionState.status).toBe(ConnectionStatus.connected);
							});
						});
					});

					describe("and connect fails", () => {
						beforeEach(() => {
							hubStartSpy.mockReturnValue(promiseDelayReject(5));
						});

						it("should have status disconnected", async () => {
							const connected = SUT.connect();
							await promiseDelayResolve(2); // wait first try
							await SUT.disconnect();

							await connected;
							await promiseDelayResolve(50); // ensure there are no pending connects

							expect(SUT.connectionState.status).toBe(ConnectionStatus.disconnected);
							expect(hubStartSpy).toHaveBeenCalledTimes(1);
						});
					});
				});

				describe("and fails to connect", () => {
					beforeEach(() => {
						hubStartSpy.mockRejectedValue(new Error("Error while connecting"));
					});

					it("should have status reconnecting", async () => {
						void SUT.connect();

						const state = await firstValueFrom(SUT.connectionState$.pipe(skip(1)));

						expect(state.status).toBe(ConnectionStatus.connecting);
						expect(state.reason).toBe("reconnecting");
					});

					it("should reject when retry attempts limit reached", async () => {
						await expect(SUT.connect()).rejects.toThrow(errorCodes.retryLimitsReached);

						expect(hubStartSpy).toHaveBeenCalledTimes(4); // the first start plus 3 retries
					});

					it("should reject a concurrent connect when retry attempts limit reached", async () => {
						const firstConnect = SUT.connect();

						await expect(SUT.connect()).rejects.toThrow(errorCodes.retryLimitsReached);
						await expect(firstConnect).rejects.toThrow(errorCodes.retryLimitsReached);
					});

					describe("when disconnect is invoked", () => {
						it("should stop retrying", async () => {
							const connected = SUT.connect();
							await firstValueFrom(SUT.connectionState$.pipe(skip(1)));

							await SUT.disconnect();
							await connected;
							await promiseDelayResolve(50); // ensure there are no pending connects

							expect(SUT.connectionState.status).toBe(ConnectionStatus.disconnected);
							expect(hubStartSpy).toHaveBeenCalledTimes(1);
						});
					});
				});
			});
		});

		describe("given a connected connection", () => {
			beforeEach(() => {
				SUT = createSUT();
				hubBackend = mockConnBuilder.getBackend();
				return SUT.connect();
			});

			describe("when disconnect is invoked", () => {
				it("should have status as disconnected", async () => {
					await SUT.disconnect();
					hubBackend.disconnect();

					expect(SUT.connectionState.status).toBe(ConnectionStatus.disconnected);
				});
			});

			describe("when disconnects from server", () => {
				beforeEach(() => {
					// todo: check if redundant
					hubStartSpy = vi.spyOn(hubBackend.connection, "start");
					hubStopSpy = vi.spyOn(hubBackend.connection, "stop");
				});

				it("should reconnect", () => {
					const reconnect$ = SUT.connectionState$.pipe(
						first(),
						tap(state => expect(state.status).toBe(ConnectionStatus.connected)),
						tap(() => hubBackend.disconnect(new Error("Disconnected by the server for auto reconnect"))),
						switchMap(() => SUT.connectionState$.pipe(first(x => x.status === ConnectionStatus.connected))),
						tap(state => {
							expect(state.status).toBe(ConnectionStatus.connected);
							expect(hubStartSpy).toBeCalledTimes(1);
							expect(hubStopSpy).not.toBeCalled();
						}),
						first(),
					);
					return lastValueFrom(reconnect$);
				});

				describe("and server is encountering issues", () => {
					beforeEach(() => {
						vi.useFakeTimers();
						hubStartSpy.mockRejectedValue(new Error("Server unavailable"));
					});

					afterEach(() => {
						SUT.dispose();
						vi.useRealTimers();
					});

					async function exhaustStartRetries() {
						hubBackend.disconnect(new Error("Transport failed"));
						await vi.advanceTimersByTimeAsync(40);
						expect(hubStartSpy).toHaveBeenCalledTimes(4);
						expect(SUT.connectionState).toEqual({
							status: ConnectionStatus.disconnected,
							reason: errorCodes.retryLimitsReached,
						});
					}

					it("should stop reconnecting after maximum attempts", async () => {
						await exhaustStartRetries();
						await vi.advanceTimersByTimeAsync(AUTO_RECONNECT_RECOVER_INTERVAL - 1);

						expect(hubStartSpy).toHaveBeenCalledTimes(4);
					});

					it("should reset maximum attempts after trigger disconnect + connect", async () => {
						await exhaustStartRetries();
						await SUT.disconnect();
						hubStartSpy.mockResolvedValue(undefined);

						await SUT.connect();
						hubBackend.disconnect(new Error("Transport failed again"));
						await vi.advanceTimersByTimeAsync(10);

						expect(hubStartSpy).toHaveBeenCalledTimes(6);
						expect(SUT.connectionState.status).toBe(ConnectionStatus.connected);
					});

					it("should reset maximum attempts after exceeding the recover duration", async () => {
						await exhaustStartRetries();
						hubStartSpy.mockResolvedValue(undefined);

						await vi.advanceTimersByTimeAsync(AUTO_RECONNECT_RECOVER_INTERVAL + 10);

						expect(hubStartSpy).toHaveBeenCalledTimes(5);
						expect(SUT.connectionState.status).toBe(ConnectionStatus.connected);
					});
				});
			});
		});
	});
});