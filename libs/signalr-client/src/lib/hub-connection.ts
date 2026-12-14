import { type HubConnection as SignalRHubConnection, HubConnectionBuilder as SignalRHubConnectionBuilder } from "@microsoft/signalr";
import {
	from,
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
	ConnectionStatus,
	type HubConnectionOptions,
	type ReconnectionStrategyOptions,
	InternalConnectionStatus,
	errorCodes,
	DesiredConnectionStatus,
} from "./hub-connection.model";
import type {
	HubDefinition,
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
import type { Dictionary } from "./utils/dictionary";
import { buildQueryString } from "./utils/query-string";
import { emptyNext } from "./utils/rxjs";

const errorReasonName = "error";
const disconnectedState = Object.freeze<ConnectionState>({ status: ConnectionStatus.disconnected });
const connectedState = Object.freeze<ConnectionState>({ status: ConnectionStatus.connected });
const connectingState = Object.freeze<ConnectionState>({ status: ConnectionStatus.connecting });

// todo: rename HubClient?
export class HubConnection<THub extends HubDefinition = UntypedHub> {
	get connectionState(): ConnectionState {
		return this._connectionState$.value;
	}

	/** Gets the connection state. */
	get connectionState$(): Observable<ConnectionState> {
		return this._connectionState$.asObservable();
	}

	/** Gets whether the app wants the hub connected (`connect`) or disconnected (`disconnect`), whatever the connection state. */
	get desiredStatus(): DesiredConnectionStatus {
		return this._desiredStatus$.value;
	}

	/** Gets the desired status updates; tells a close the app asked for from one it did not. */
	get desiredStatus$(): Observable<DesiredConnectionStatus> {
		return this._desiredStatus$.asObservable();
	}

	/** Gets the key for the hub client. */
	get key(): string {
		return this._key;
	}

	/** Gets the SignalR connection ID, or undefined when no ID is available. */
	get connectionId(): string | undefined {
		return this.hubConnection?.connectionId ?? undefined;
	}

	private _key: string;
	private source: string;
	private hubConnection!: SignalRHubConnection;
	private stopping = false;
	private retry: ReconnectionStrategyOptions;
	private reconnectOnCleanClose: boolean;
	private hubConnectionOptions$: BehaviorSubject<HubConnectionOptions>;
	private _connectionState$ = new BehaviorSubject<ConnectionState>(disconnectedState);
	private _desiredStatus$ = new BehaviorSubject<DesiredConnectionStatus>(DesiredConnectionStatus.disconnected);
	private internalConnStatus$ = new BehaviorSubject<InternalConnectionStatus>(InternalConnectionStatus.disconnected);
	private connectionBuilder = new SignalRHubConnectionBuilder();
	private readonly _destroy$ = new Subject<void>();

	private waitUntilConnect$ = this.connectionState$.pipe(
		distinctUntilChanged((x, y) => x.status === y.status),
		skipUntil(this.connectionState$.pipe(filter(x => x.status === ConnectionStatus.connected))),
	);

	constructor(connectionOption: HubConnectionOptions) {
		this._key = connectionOption.key;
		this.source = `[${connectionOption.key}] HubConnection ::`;

		this.retry = connectionOption.options?.retry ?? {};
		this.reconnectOnCleanClose = connectionOption.options?.reconnectOnCleanClose ?? false;
		this.hubConnectionOptions$ = new BehaviorSubject<HubConnectionOptions>(connectionOption);

		const connection$ = this.hubConnectionOptions$.pipe(
			map(connectionOpts => [connectionOpts, this.internalConnStatus$.value] as [HubConnectionOptions, InternalConnectionStatus]),
			switchMap(([connectionOpts, prevConnectionStatus]) =>
				this._disconnect().pipe(
					map(() => this.mergeConnectionData(connectionOpts)),
					map(buildQueryString),
					tap(queryString => {
						this.connectionBuilder.withUrl(`${connectionOpts.endpointUri}${queryString}`, connectionOpts.options!);

						if (connectionOpts.protocol) {
							this.connectionBuilder = this.connectionBuilder.withHubProtocol(connectionOpts.protocol);
						}

						this.hubConnection = this.connectionBuilder.build();
						connectionOpts.configureSignalRHubConnection?.(this.hubConnection);
						this.hubConnection.onclose(err => {
							this.internalConnStatus$.next(InternalConnectionStatus.disconnected);
							if (err) {
								console.error(`${this.source} session disconnected with errors`, { name: err.name, message: err.message });
								this._connectionState$.next({
									status: ConnectionStatus.disconnected,
									reason: errorReasonName,
									data: { name: err.name, message: err.message },
								});
							} else {
								console.warn(`${this.source} session disconnected`);
								this._connectionState$.next(disconnectedState);
							}
						});
					}),
					tap(() => this.internalConnStatus$.next(InternalConnectionStatus.ready)),
					filter(() => prevConnectionStatus === InternalConnectionStatus.connected),
					switchMap(() => this.openConnection()),
				),
			),
			takeUntil(this._destroy$),
		);
		const desiredDisconnected$ = this._desiredStatus$.pipe(
			filter(status => status === DesiredConnectionStatus.disconnected),
			// tap(status => console.warn(">>>> [desiredDisconnected$] desired disconnected", { internalConnStatus$: this.internalConnStatus$.value, desiredStatus: status })),
			tap(() => {
				if (this._connectionState$.value.status !== ConnectionStatus.disconnected) {
					// console.warn(">>>> [desiredDisconnected$] _disconnect");
					// note: ideally delayWhen disconnect first, though for some reason obs not bubbling
					this._disconnect();
				}
			}),
			tap(() => this._connectionState$.next(disconnectedState)),
			takeUntil(this._destroy$),
		);

		const reconnectOnDisconnect$ = this.reconnectOnDisconnect$().pipe(takeUntil(this._destroy$));

		[desiredDisconnected$, reconnectOnDisconnect$, connection$].forEach((x: Observable<unknown>) => x.subscribe());
	}

	connect(data?: () => Dictionary<string>): Observable<void> {
		// console.warn("[connect] init", data);
		this._desiredStatus$.next(DesiredConnectionStatus.connected);
		if (this._connectionState$.value.status !== ConnectionStatus.disconnected) {
			console.warn(`${this.source} session already connecting/connected`);
			return emptyNext();
		}
		if (data) {
			this.setData(data);
		}
		// todo: refactor this and use subject only instead
		return emptyNext().pipe(
			switchMap(() =>
				this.internalConnStatus$.pipe(
					tap(x => {
						if (x === InternalConnectionStatus.disconnected) {
							this.hubConnectionOptions$.next(this.hubConnectionOptions$.value);
						}
					}),
					skipUntil(this.internalConnStatus$.pipe(filter(x => x === InternalConnectionStatus.ready))),
					first(),
				),
			),
			switchMap(() => this.openConnection()),
			// tap(x => console.warn(">>>> connect - ready", x)),
		);
	}

	disconnect(): Observable<void> {
		// console.warn("[disconnect] init");
		this._desiredStatus$.next(DesiredConnectionStatus.disconnected);
		return this.untilDisconnects$();
	}

	setData(getData: () => Dictionary<string>): void {
		const connection = this.hubConnectionOptions$.value;
		connection.getData = getData;
		this.hubConnectionOptions$.next(connection);
	}

	/** Subscribes to an event, forwarding only its first argument; a handler without arguments emits undefined. */
	on<TName extends HubEventName<THub>>(methodName: TName): Observable<HubEventResult<THub, TName>> {
		type TResult = HubEventResult<THub, TName>;
		const stream$ = new Observable<TResult>(observer => {
			const updateEvent = (latestValue: TResult) => observer.next(latestValue);
			this.hubConnection.on(methodName.toString(), updateEvent);
			return () => this.hubConnection.off(methodName.toString(), updateEvent);
		});

		return this.activateStreamWithRetry(stream$);
	}

	/** Subscribes to a server stream with its declared arguments and item type. */
	stream<TName extends HubStreamName<THub>>(methodName: TName, ...args: HubStreamArgs<THub, TName>): Observable<HubStreamResult<THub, TName>> {
		type TResult = HubStreamResult<THub, TName>;
		const stream$ = new Observable<TResult>(observer => {
			const subscription = this.hubConnection.stream<TResult>(methodName.toString(), ...args).subscribe({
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
						filter(() => this.internalConnStatus$.value === InternalConnectionStatus.connected),
						switchMap(() => this.sendUntyped("StreamUnsubscribe", methodName, ...args)),
					)
					.subscribe();
			};
		});

		return this.activateStreamWithRetry(stream$);
	}

	/** Sends a method call without waiting for a server result. */
	send<TName extends HubMethodName<THub>>(methodName: TName, ...args: HubMethodArgs<THub, TName>): Observable<void> {
		return this.sendUntyped(methodName, ...args);
	}

	/** Invokes a server method and emits its awaited result. */
	invoke<TName extends HubMethodName<THub>>(methodName: TName, ...args: HubMethodArgs<THub, TName>): Observable<HubMethodResult<THub, TName>> {
		return from(this.hubConnection.invoke<HubMethodResult<THub, TName>>(methodName, ...args));
	}

	dispose(): void {
		this.disconnect();
		this._desiredStatus$.complete();
		this._connectionState$.complete();
		this.internalConnStatus$.complete();
		this._destroy$.next();
		this._destroy$.complete();
	}

	private sendUntyped(methodName: string, ...args: unknown[]): Observable<void> {
		return from(this.hubConnection.send(methodName, ...args));
	}

	private _disconnect(): Observable<void> {
		// console.warn("[_disconnect] init", this.internalConnStatus$.value, this._connectionState$.value);
		if (this._connectionState$.value.status === ConnectionStatus.disconnected) {
			return emptyNext();
		}
		// A local stop (including setData) must not schedule a clean-close reconnect.
		this.stopping = true;
		return from(
			this.hubConnection.stop().finally(() => {
				this.stopping = false;
			}),
		);
	}

	private untilDisconnects$(): Observable<void> {
		return this.connectionState$.pipe(
			first(state => state.status !== ConnectionStatus.connected),
			map(() => undefined),
		);
	}

	private untilDesiredDisconnects$(): Observable<void> {
		return this._desiredStatus$.pipe(
			first(state => state === DesiredConnectionStatus.disconnected),
			map(() => undefined),
		);
	}

	private openConnection() {
		// console.warn("[openConnection]");
		return emptyNext().pipe(
			// tap(x => console.warn(">>>> openConnection - attempting to connect", x)),
			tap(() => this._connectionState$.next(connectingState)),
			switchMap(() => from(this.hubConnection.start())),
			// tap(x => console.warn(">>>> [openConnection] - connection established", x)),
			retry({
				delay: (_error, retryCount) => {
					if (this.retry.maximumAttempts && retryCount > this.retry.maximumAttempts) {
						return throwError(() => new Error(errorCodes.retryLimitsReached));
					}
					const nextRetryMs = getReconnectionDelay(this.retry, retryCount);
					console.debug(`${this.source} connect :: retrying`, { retryCount, maximumAttempts: this.retry.maximumAttempts, nextRetryMs });
					this._connectionState$.next({
						status: ConnectionStatus.connecting,
						reason: "reconnecting",
						data: { retryCount, maximumAttempts: this.retry.maximumAttempts, nextRetryMs },
					});
					// todo: refactor with subject instead e.g.
					this.hubConnectionOptions$.next(this.hubConnectionOptions$.value);

					return timer(nextRetryMs);
				},
			}),
			catchError(error => {
				this.markRetryExhausted();
				return throwError(() => error);
			}),
			tap(() => this.internalConnStatus$.next(InternalConnectionStatus.connected)),
			tap(() => this._connectionState$.next(connectedState)),
			takeUntil(this.untilDesiredDisconnects$()),
		);
	}

	private activateStreamWithRetry<TResult>(stream$: Observable<TResult>): Observable<TResult> {
		return this.waitUntilConnect$.pipe(
			switchMap(() =>
				stream$.pipe(
					retry({
						delay: () =>
							timer(1).pipe(
								// workaround - when connection disconnects, stream errors fires before `signalr.onClose`
								delayWhen(() => this.waitUntilConnect$),
							),
					}),
				),
			),
		);
	}

	private mergeConnectionData(options: HubConnectionOptions): Dictionary<string> {
		return { ...options.defaultData?.(), ...options.getData?.() };
	}

	private shouldReconnect(state: ConnectionState): boolean {
		return (
			state.status === ConnectionStatus.disconnected &&
			this._desiredStatus$.value === DesiredConnectionStatus.connected &&
			(state.reason === errorReasonName || (!state.reason && !this.stopping && this.reconnectOnCleanClose))
		);
	}

	private markRetryExhausted(): void {
		this.internalConnStatus$.next(InternalConnectionStatus.disconnected);
		this._connectionState$.next({
			status: ConnectionStatus.disconnected,
			reason: errorCodes.retryLimitsReached,
		});
	}

	private reconnectOnDisconnect$(): Observable<void> {
		const onServerDisconnect$ = this._connectionState$.pipe(
			pairwise(),
			// Start retries own failures while connecting; do not replace an in-flight start.
			filter(([previous]) => previous.status !== ConnectionStatus.connecting),
			filter(([, state]) => this.shouldReconnect(state)),
			map(() => "retry" as const),
		);
		const onConnected$ = this.connectionState$.pipe(filter(state => state.status === ConnectionStatus.connected));
		const onDisconnect$ = this._desiredStatus$.pipe(filter(state => state === DesiredConnectionStatus.disconnected));
		const resetAttempts$ = merge(onConnected$, onDisconnect$).pipe(map(() => "reset" as const));
		const maxAttemptReset$ = this.connectionState$.pipe(
			filter(state => state.reason === errorCodes.retryLimitsReached),
			switchMap(() =>
				timer(this.retry.autoReconnectRecoverInterval || 900000).pipe(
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
				if (this.retry.maximumAttempts && retryCount > this.retry.maximumAttempts) {
					this.markRetryExhausted();
					return EMPTY;
				}
				const nextRetryMs = getReconnectionDelay(this.retry, retryCount);
				const delay$ = nextRetryMs ? timer(nextRetryMs).pipe(map(() => undefined)) : emptyNext();
				return delay$.pipe(
					switchMap(() => this.connect()),
					// Keep listening for recovery after a failed batch of start retries.
					catchError(() => EMPTY),
					takeUntil(this.untilDesiredDisconnects$()),
				);
			}),
		);
	}
}