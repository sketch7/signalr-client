# Streams

```ts
interface HeroHub {
  streams: { HeroUpdates(id: string): Hero };
}

const hub = factory.get<HeroHub>("hero");
const sub = hub.stream("HeroUpdates", "1").subscribe(hero => console.log(hero.name));

sub.unsubscribe();
```

- Use when: the server method streams items, such as an ASP.NET `IAsyncEnumerable<T>` or `ChannelReader<T>`.
- Avoid when: the server broadcasts to many clients; declare an event and use `on`.

## Behavior

- The stream opens once the connection is `connected`, so subscribe before or after `connect()`.
- After a reconnect or a `setData` rebuild, the old native stream is disposed and a new one opens with the same arguments.
- A stream error disposes the native stream and opens a new one once connected; subscribers don't receive the error.
- Server completion completes the observable.
- Each subscription opens its own native stream.

## Unsubscribing

Unsubscribing disposes the native stream subscription, which cancels it on the server. While connected, it also sends a `StreamUnsubscribe` message with the stream name and arguments:

```ts
hub.stream("HeroUpdates", "1").subscribe().unsubscribe();
// server receives: StreamUnsubscribe("HeroUpdates", "1")
```

Declare a `StreamUnsubscribe(name, ...args)` hub method on the server only if it needs extra cleanup. The message is internal and is not part of your hub's `methods`.