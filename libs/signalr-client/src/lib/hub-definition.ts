type HubHandler = (...args: never[]) => unknown;
type HubSection<THub, TSection extends keyof HubDefinition> = TSection extends keyof THub ? NonNullable<THub[TSection]> : never;
type HandlerName<TSection> = Extract<{ [TName in keyof TSection]: TSection[TName] extends HubHandler ? TName : never }[keyof TSection], string>;
type Handler<TSection, TName extends PropertyKey> = TName extends keyof TSection ? Extract<TSection[TName], HubHandler> : never;

/**
 * Optional server-to-client events, client-to-server methods, and server streams. Each section maps names to handler signatures.
 *
 * @example
 * ```ts
 * interface Hero { id: string }
 * interface AppHub {
 *   events: { HeroChanged(hero: Hero): void };
 *   methods: { GetHero(id: string): Promise<Hero> };
 *   streams: { HeroUpdates(id: string): Promise<Hero> };
 * }
 * const hub = factory.get<AppHub>("app");
 * hub.on("HeroChanged"); // Observable<Hero>
 * hub.invoke("GetHero", "1"); // Observable<Hero>
 * hub.stream("HeroUpdates", "1"); // Observable<Hero>
 * ```
 *
 * @remarks Overloaded handlers resolve to the last overload for arguments and results.
 */
export interface HubDefinition {
	events?: object;
	methods?: object;
	streams?: object;
}

/** Default hub accepting string names and unknown arguments, with unknown results. */
export interface UntypedHub {
	events: Record<string, (...args: unknown[]) => unknown>;
	methods: Record<string, (...args: unknown[]) => unknown>;
	streams: Record<string, (...args: unknown[]) => unknown>;
}

/** String names of server-to-client event handlers. */
export type HubEventName<THub extends HubDefinition> = HandlerName<HubSection<THub, "events">>;
/** Parameters declared by a server-to-client event handler. */
export type HubEventArgs<THub extends HubDefinition, TName extends HubEventName<THub>> = Parameters<Handler<HubSection<THub, "events">, TName>>;
/** First event parameter, or void for a handler without parameters; later parameters are not forwarded. */
export type HubEventResult<THub extends HubDefinition, TName extends HubEventName<THub>> =
	HubEventArgs<THub, TName> extends [] ? void : HubEventArgs<THub, TName>[0];

/** String names of client-to-server methods. */
export type HubMethodName<THub extends HubDefinition> = HandlerName<HubSection<THub, "methods">>;
/** Arguments accepted by a client-to-server method. */
export type HubMethodArgs<THub extends HubDefinition, TName extends HubMethodName<THub>> = Parameters<Handler<HubSection<THub, "methods">, TName>>;
/** Awaited result of a client-to-server method invocation. */
export type HubMethodResult<THub extends HubDefinition, TName extends HubMethodName<THub>> = Awaited<
	ReturnType<Handler<HubSection<THub, "methods">, TName>>
>;

/** String names of server streams. */
export type HubStreamName<THub extends HubDefinition> = HandlerName<HubSection<THub, "streams">>;
/** Arguments accepted by a server stream. */
export type HubStreamArgs<THub extends HubDefinition, TName extends HubStreamName<THub>> = Parameters<Handler<HubSection<THub, "streams">, TName>>;
/** Awaited item returned by a server stream. */
export type HubStreamResult<THub extends HubDefinition, TName extends HubStreamName<THub>> = Awaited<
	ReturnType<Handler<HubSection<THub, "streams">, TName>>
>;