import {
	type HubConnection as SignalRHubConnection,
	HubConnectionBuilder as SignalRHubConnectionBuilder,
	type ILogger,
	LogLevel,
} from "@microsoft/signalr";
import {
	from,
	firstValueFrom,
	finalize,
	BehaviorSubject,
	Observable,
	timer,
	throwError,
	Subject,
	EMPTY,
	merge,
	tap,
	map,
	filter,
	switchMap,
	skipUntil,
	delay,
	first,
	delayWhen,
	distinctUntilChanged,
	takeUntil,
	retry,
	scan,
	catchError,
	pairwise,
} from "rxjs";

import {
	type ConnectionState,
	type ConnectOptions,
	type HubConnectionOptions,
	type ReconnectionStrategyOptions,
	type InternalConnectionStatus,
	errorCodes,
	type DesiredConnectionStatus,
} from "./hub-connection.model";
import type {
	HubDef,
	UntypedHub,
	HubEventName,
	HubEventResult,
	HubMethodName,
	HubMethodArgs,
	HubMethodResult,
	HubStreamName,
	HubStreamArgs,
	HubStreamResult,
} from "./hub-definition";
import { getReconnectionDelay } from "./reconnection-strategy";
import { createLogger } from "./utils/logger";
import { appendQueryString } from "./utils/query-string";
import { emptyNext } from "./utils/rxjs";

const errorReasonName = "error";
const disconnectedState = Object.freeze<ConnectionState>({ status: "disconnected" });
const connectedState = Object.freeze<ConnectionState>({ status: "connected" });
const connectingState = Object.freeze<ConnectionState>({ status: "connecting" });

export class HubConnection<THub extends HubDef = UntypedHub> {
	get connectionState(): ConnectionState {
		return this.#connectionStateSubject$.value;
	}

	/** Gets the connection state. */
	get connectionState$(): Observable<ConnectionState> {
		return this.#connectionStateSubject$.asObservable();
	}

	/** Gets whether the app wants the hub connected (`connect`) or disconnected (`disconnect`), whatever the connection state. */
	get desiredStatus(): DesiredConnectionStatus {
		return this.#desiredStatusSubject$.value;
	}

	/** Gets the desired status updates; tells a close the app asked for from one it did not. */
	get desiredStatus$(): Observable<DesiredConnectionStatus> {
		return this.#desiredStatusSubject$.asObservable();
	}

	/** Gets the SignalR connection ID, or undefined when no ID is available. */
	get connectionId(): string | undefined {
		return this.#hubConnection.connectionId ?? undefined;
	}

	/** Gets the key for the hub client. */
	readonly key: string;

	#source: string;
	#logger: ILogger;
	#hubConnection!: SignalRHubConnection;
	#stopping = false;
	#disposed = false;
	#stopPromise: Promise<void> | undefined;
	#retry: ReconnectionStrategyOptions;
	#reconnectOnCleanClose: boolean;
	#hubConnectionOptions$: BehaviorSubject<HubConnectionOptions>;
	#connectionStateSubject$ = new BehaviorSubject<ConnectionState>(disconnectedState);
	#desiredStatusSubject$ = new BehaviorSubject<DesiredConnectionStatus>("disconnected");
	#internalConnStatus$ = new BehaviorSubject<InternalConnectionStatus>("disconnected");
	#connectionBuilder = new SignalRHubConnectionBuilder();
	readonly #destroy$ = new Subject<void>();

	#waitUntilConnect$ = this.connectionState$.pipe(
		distinctUntilChanged((x, y) => x.status === y.status),
		skipUntil(this.connectionState$.pipe(filter(x => x.status === "connected"))),
	);

	constructor(connectionOption: HubConnectionOptions) {
		this.key = connectionOption.key;
		this.#source = `[${connectionOption.key}] HubConnection ::`;
		this.#logger = createLogger(connectionOption.options?.logger);
		// One logger for the library and SignalR's hub-level logs; the transport reads options.logger itself.
		this.#connectionBuilder.configureLogging(this.#logger);

		this.#retry = connectionOption.options?.retry ?? {};
		this.#reconnectOnCleanClose = connectionOption.options?.reconnectOnCleanClose ?? false;
		this.#hubConnectionOptions$ = new BehaviorSubject<HubConnectionOptions>({ ...connectionOption });

		const connection$ = this.#hubConnectionOptions$.pipe(
			map(connectionOpts => [connectionOpts, this.#internalConnStatus$.value] as const),
			switchMap(([connectionOpts, prevConnectionStatus]) => {
				const stopped = this.#disconnectNative();
				return (stopped ? from(stopped) : emptyNext()).pipe(
					map(() => appendQueryString(connectionOpts.endpointUri, this.#mergeConnectionData(connectionOpts))),
					tap(url => {
						this.#connectionBuilder.withUrl(url, connectionOpts.options ?? {});

						if (connectionOpts.protocol) {
							this.#connectionBuilder = this.#connectionBuilder.withHubProtocol(connectionOpts.protocol);
						}

						const hubConnection = this.#connectionBuilder.build();
						this.#hubConnection = hubConnection;
						connectionOpts.configureSignalRHubConnection?.(hubConnection);
						hubConnection.onclose(err => {
							// A replaced connection's late close must not touch the current one.
							if (hubConnection !== this.#hubConnection) {
								return;
							}
							this.#internalConnStatus$.next("disconnected");
							if (err) {
								this.#logger.log(
									LogLevel.Error,
									`${this.#source} session disconnected with errors ${JSON.stringify({ name: err.name, message: err.message })}`,
								);
								this.#connectionStateSubject$.next({
									status: "disconnected",
									reason: errorReasonName,
									data: { name: err.name, message: err.message },
								});
							} else {
								this.#logger.log(LogLevel.Warning, `${this.#source} session disconnected`);
								this.#connectionStateSubject$.next(disconnectedState);
							}
						});
					}),
					tap(() => this.#internalConnStatus$.next("ready")),
					filter(() => prevConnectionStatus === "connected"),
					switchMap(() => this.#openConnection()),
				);
			}),
			takeUntil(this.#destroy$),
		);
		const desiredDisconnected$ = this.#desiredStatusSubject$.pipe(
			filter(status => status === "disconnected"),
			tap(() => {
				if (this.#connectionStateSubject$.value.status === "connecting") {
					// stop() waits for a pending start, up to the HTTP timeout: stop in the background and rebuild on the next connect.
					void this.#hubConnection.stop().catch(error => this.#logStopFailure(error));
					this.#internalConnStatus$.next("disconnected");
				} else {
					this.#stopPromise = this.#disconnectNative();
				}
			}),
			tap(() => this.#connectionStateSubject$.next(disconnectedState)),
			takeUntil(this.#destroy$),
		);

		const reconnectOnDisconnect$ = this.#reconnectOnDisconnect$().pipe(takeUntil(this.#destroy$));

		[desiredDisconnected$, reconnectOnDisconnect$, connection$].forEach((x: Observable<unknown>) => x.subscribe());
	}

	/**
	 * Connects and resolves once connected, or at once when already connected; a connect already in progress is awaited.
	 * Rejects with `Error(errorCodes.retryLimitsReached)` when start retries run out, or with `signal.reason` when aborted.
	 * Resolves without connecting when `disconnect()` cancels it. Rejects after `dispose()`.
	 */
	connect({ data, signal }: ConnectOptions = {}): Promise<void> {
		const promise = this.#disposed
			? Promise.reject(new Error(`${this.#source} connect :: connection is disposed`))
			: signal?.aborted
				? Promise.reject(signal.reason)
				: this.#connectWithSignal(data, signal);
		// Callers who await still get the rejection; fire-and-forget callers get no unhandled rejection.
		promise.catch(() => undefined);
		return promise;
	}

	#connectWithSignal(data: ConnectOptions["data"], signal: AbortSignal | undefined): Promise<void> {
		const inProgress = this.#connectionStateSubject$.value.status !== "disconnected";
		const connect$ = this.#connect$(data).pipe(switchMap(() => (inProgress ? this.#untilConnectSettles$() : emptyNext())));
		return new Promise<void>((resolve, reject) => {
			const onAbort = () => {
				subscription.unsubscribe();
				reject(signal?.reason);
				// Reject before disconnecting, so the cancelled connect cannot resolve first.
				void this.disconnect();
			};
			signal?.addEventListener("abort", onAbort, { once: true });
			const subscription = connect$
				.pipe(finalize(() => signal?.removeEventListener("abort", onAbort)))
				.subscribe({ complete: resolve, error: reject });
		});
	}

	/**
	 * Disconnects, cancelling pending retries; resolves once disconnected and, when it was connected, once SignalR stopped.
	 * A connection still starting stops in the background; the next `connect()` uses a fresh one.
	 */
	async disconnect(): Promise<void> {
		if (this.#disposed) {
			return;
		}
		this.#desiredStatusSubject$.next("disconnected");
		// filter, not first: after dispose the completed state must resolve, not reject with EmptyError.
		const disconnected$ = this.connectionState$.pipe(filter(state => state.status !== "connected"));
		await firstValueFrom(disconnected$, { defaultValue: undefined });
		await this.#stopPromise;
	}

	#connect$(data?: () => Record<string, string>): Observable<void> {
		this.#desiredStatusSubject$.next("connected");
		if (this.#connectionStateSubject$.value.status !== "disconnected") {
			this.#logger.log(LogLevel.Debug, `${this.#source} session already connecting/connected`);
			return emptyNext();
		}
		if (data) {
			this.setData(data);
		}
		return emptyNext().pipe(
			switchMap(() =>
				this.#internalConnStatus$.pipe(
					tap(x => {
						if (x === "disconnected") {
							this.#hubConnectionOptions$.next(this.#hubConnectionOptions$.value);
						}
					}),
					skipUntil(this.#internalConnStatus$.pipe(filter(x => x === "ready"))),
					first(),
				),
			),
			switchMap(() => this.#openConnection()),
		);
	}

	setData(getData: () => Record<string, string>): void {
		this.#hubConnectionOptions$.next({ ...this.#hubConnectionOptions$.value, getData });
	}

	/** Subscribes to an event, forwarding only its first argument; a handler without arguments emits undefined. */
	on<TName extends HubEventName<THub>>(methodName: TName): Observable<HubEventResult<THub, TName>> {
		type TResult = HubEventResult<THub, TName>;
		const stream$ = new Observable<TResult>(observer => {
			const hubConnection = this.#hubConnection;
			const updateEvent = (latestValue: TResult) => observer.next(latestValue);
			hubConnection.on(methodName, updateEvent);
			return () => hubConnection.off(methodName, updateEvent);
		});

		return this.#activateStreamWithRetry(stream$);
	}

	/** Subscribes to a server stream with its declared arguments and item type. */
	stream<TName extends HubStreamName<THub>>(methodName: TName, ...args: HubStreamArgs<THub, TName>): Observable<HubStreamResult<THub, TName>> {
		type TResult = HubStreamResult<THub, TName>;
		const stream$ = new Observable<TResult>(observer => {
			const hubConnection = this.#hubConnection;
			const subscription = hubConnection.stream<TResult>(methodName, ...args).subscribe({
				closed: false,
				next: item => observer.next(item),
				error: err => {
					if (err && err.message !== "Invocation cancelled due to connection being closed.") {
						observer.error(err);
					}
				},
				complete: () => observer.complete(),
			});
			return () => {
				subscription.dispose();
				emptyNext()
					.pipe(
						delay(1), // workaround - when connection disconnects, stream errors fires before `signalr.onClose`
						// Only the connection that opened the stream knows it.
						filter(() => hubConnection === this.#hubConnection && this.#internalConnStatus$.value === "connected"),
						switchMap(() => hubConnection.send("StreamUnsubscribe", methodName, ...args)),
						catchError(error => {
							this.#logger.log(LogLevel.Debug, `${this.#source} StreamUnsubscribe failed ${String(error)}`);
							return EMPTY;
						}),
					)
					.subscribe();
			};
		});

		return this.#activateStreamWithRetry(stream$);
	}

	/** Sends a method call at once and resolves when sent, without waiting for a server result. */
	send<TName extends HubMethodName<THub>>(methodName: TName, ...args: HubMethodArgs<THub, TName>): Promise<void> {
		return this.#hubConnection.send(methodName, ...args);
	}

	/** Invokes a server method at once and resolves with its result. */
	invoke<TName extends HubMethodName<THub>>(methodName: TName, ...args: HubMethodArgs<THub, TName>): Promise<HubMethodResult<THub, TName>> {
		return this.#hubConnection.invoke<HubMethodResult<THub, TName>>(methodName, ...args);
	}

	/** Disconnects and completes the observables; a disposed connection rejects `connect()`. */
	dispose(): void {
		void this.disconnect();
		this.#disposed = true;
		this.#desiredStatusSubject$.complete();
		this.#connectionStateSubject$.complete();
		this.#internalConnStatus$.complete();
		this.#destroy$.next();
		this.#destroy$.complete();
	}

	/** Stops the native connection, or returns undefined when there is nothing to stop; never rejects. */
	#disconnectNative(): Promise<void> | undefined {
		if (this.#connectionStateSubject$.value.status === "disconnected") {
			return undefined;
		}
		// A local stop (including setData) must not schedule a clean-close reconnect.
		this.#stopping = true;
		return this.#hubConnection
			.stop()
			.catch(error => this.#logStopFailure(error))
			.finally(() => {
				this.#stopping = false;
			});
	}

	#logStopFailure(error: unknown): void {
		this.#logger.log(LogLevel.Debug, `${this.#source} stop failed ${String(error)}`);
	}

	/** Waits for an in-progress connect: completes once connected or cancelled by a disconnect, errors when retries run out. */
	#untilConnectSettles$(): Observable<void> {
		return this.connectionState$.pipe(
			// A retry's rebuild can briefly report disconnected, so settle only on these.
			first(
				state =>
					state.status === "connected" || state.reason === errorCodes.retryLimitsReached || this.#desiredStatusSubject$.value === "disconnected",
			),
			map(state => {
				if (state.reason === errorCodes.retryLimitsReached) {
					throw new Error(errorCodes.retryLimitsReached);
				}
			}),
		);
	}

	#untilDesiredDisconnects$(): Observable<void> {
		return this.#desiredStatusSubject$.pipe(
			first(state => state === "disconnected"),
			map(() => undefined),
		);
	}

	#openConnection() {
		return emptyNext().pipe(
			tap(() => this.#connectionStateSubject$.next(connectingState)),
			switchMap(() => from(this.#hubConnection.start())),
			retry({
				delay: (_error, retryCount) => {
					if (this.#retry.maximumAttempts && retryCount > this.#retry.maximumAttempts) {
						return throwError(() => new Error(errorCodes.retryLimitsReached));
					}
					const nextRetryMs = getReconnectionDelay(this.#retry, retryCount);
					this.#logger.log(
						LogLevel.Debug,
						`${this.#source} connect :: retrying ${JSON.stringify({ retryCount, maximumAttempts: this.#retry.maximumAttempts, nextRetryMs })}`,
					);
					this.#connectionStateSubject$.next({
						status: "connecting",
						reason: "reconnecting",
						data: { retryCount, maximumAttempts: this.#retry.maximumAttempts, nextRetryMs },
					});
					this.#hubConnectionOptions$.next(this.#hubConnectionOptions$.value);

					return timer(nextRetryMs);
				},
			}),
			catchError(error => {
				this.#markRetryExhausted();
				return throwError(() => error);
			}),
			tap(() => this.#internalConnStatus$.next("connected")),
			tap(() => this.#connectionStateSubject$.next(connectedState)),
			takeUntil(this.#untilDesiredDisconnects$()),
		);
	}

	#activateStreamWithRetry<TResult>(stream$: Observable<TResult>): Observable<TResult> {
		return this.#waitUntilConnect$.pipe(
			switchMap(() =>
				stream$.pipe(
					retry({
						delay: () =>
							timer(1).pipe(
								// workaround - when connection disconnects, stream errors fires before `signalr.onClose`
								delayWhen(() => this.#waitUntilConnect$),
							),
					}),
				),
			),
		);
	}

	#mergeConnectionData(options: HubConnectionOptions): Record<string, string> {
		return { ...options.defaultData?.(), ...options.getData?.() };
	}

	#shouldReconnect(state: ConnectionState): boolean {
		return (
			state.status === "disconnected" &&
			this.#desiredStatusSubject$.value === "connected" &&
			(state.reason === errorReasonName || (!state.reason && !this.#stopping && this.#reconnectOnCleanClose))
		);
	}

	#markRetryExhausted(): void {
		this.#internalConnStatus$.next("disconnected");
		this.#connectionStateSubject$.next({
			status: "disconnected",
			reason: errorCodes.retryLimitsReached,
		});
	}

	#reconnectOnDisconnect$(): Observable<void> {
		const onServerDisconnect$ = this.#connectionStateSubject$.pipe(
			pairwise(),
			// Start retries own failures while connecting; do not replace an in-flight start.
			filter(([previous]) => previous.status !== "connecting"),
			filter(([, state]) => this.#shouldReconnect(state)),
			map(() => "retry" as const),
		);
		const onConnected$ = this.connectionState$.pipe(filter(state => state.status === "connected"));
		const onDisconnect$ = this.#desiredStatusSubject$.pipe(filter(state => state === "disconnected"));
		const resetAttempts$ = merge(onConnected$, onDisconnect$).pipe(map(() => "reset" as const));
		const maxAttemptReset$ = this.connectionState$.pipe(
			filter(state => state.reason === errorCodes.retryLimitsReached),
			switchMap(() =>
				timer(this.#retry.autoReconnectRecoverInterval || 900000).pipe(
					// 15 minutes default
					takeUntil(merge(onConnected$, onDisconnect$)),
				),
			),
			map(() => "recover" as const),
		);

		return merge(onServerDisconnect$, resetAttempts$, maxAttemptReset$).pipe(
			scan((attempts, event) => (event === "reset" ? 0 : event === "recover" ? 1 : attempts + 1), 0),
			// Reset the budget without cancelling the connect() that just emitted connected.
			filter(retryCount => retryCount > 0),
			switchMap(retryCount => {
				if (this.#retry.maximumAttempts && retryCount > this.#retry.maximumAttempts) {
					this.#markRetryExhausted();
					return EMPTY;
				}
				const nextRetryMs = getReconnectionDelay(this.#retry, retryCount);
				const delay$ = nextRetryMs ? timer(nextRetryMs).pipe(map(() => undefined)) : emptyNext();
				return delay$.pipe(
					switchMap(() => this.#connect$()),
					// Keep listening for recovery after a failed batch of start retries.
					catchError(() => EMPTY),
					takeUntil(this.#untilDesiredDisconnects$()),
				);
			}),
		);
	}
}