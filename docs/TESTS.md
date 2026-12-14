# Test Specs

## Clean-close reconnection specs

- Opt-in clean server closes reconnect while the hub is wanted, refreshing token data.
- The real SignalR builder and handshake invoke `accessTokenFactory` again and negotiate with the refreshed bearer token (using an in-memory transport).
- Omitted or false `reconnectOnCleanClose` preserves existing clean-close behavior.
- Error closes continue to reconnect with the option omitted or enabled.
- Clean and error closes share backoff and the maximum attempt budget; failed starts use the existing bounded start retries.
- Exhausted clean-close retries recover through `autoReconnectRecoverInterval`.
- A user disconnect cancels pending retries and prevents recovery or late closes from reconnecting; disposal cancels pending retries too.
- Local connection rebuilds (`setData`) do not schedule extra clean-close retries, including with a zero retry delay.

## connection specs

- given a disconnected connection
  - when connect is invoked
    - and while connecting disconnect was invoked
      - should disconnect
    - and hub is disposed
      - connect should complete* **implement**
    - and connected successfully
      x - should have status as connected
    - and fails to connect
      x - should retry
      - when disconnect is invoked
        x - should stop retying
      - when retry attempts limit reached
        x - should emit error
      - and while retrying disconnect was invoked
        - should disconnect

- given a connected connection
  - when disconnect is invoked
    x - should have status as disconnected
  - when disconnects
    x - should reconnect


## `setData` specs

- given a connected connection
  - when data changes
    x - should reconnect with new data
  - when data doesnt change
    - should not reconnect (xit **implement**)
- given a disconnected connection
  - when data changes
    x - should not connect


## `on` specs

- given a disconnected connection
  - when connects
      - and data is sent from server
        - should receive data

- given a connected connection
  - and data is sent from server
    - should receive data
  - and disconnects
    - should continue after reconnect

