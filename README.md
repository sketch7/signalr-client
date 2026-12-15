# @ssv/signalr-client workspace

## Packages

- [@ssv/signalr-client](./libs/signalr-client/README.md)

## Development

Use Node.js >=24.15.0 (pinned to 24.22.1) and pnpm 12.29.0. From the repository root, run `pnpm install --frozen-lockfile`, then `pnpm fmt:check`, `pnpm lint`, `pnpm test` and `pnpm build`. The type-checked build emits `libs/signalr-client/dist` and writes its exports into `libs/signalr-client/package.json`, which is published from that directory. Use `pnpm start` to watch, `pnpm tdd` for the Vitest UI, and `pnpm release --dry-run --tag rc` to preview publication.

The private root holds tooling dependencies and the release version. CD replaces `0.0.0-PLACEHOLDER` in `libs/**/{package.json,version.ts}` before building; `pre-release-build` follows the shared publish flow with `nx release version $VERSION`.

## Sibling source linking

Override `@ssv/signalr-client` with `link:../@ssv.signalr-client/libs/signalr-client` in the consuming app's `pnpm-workspace.yaml`, then install. Enable the `@ssv/source` export condition (`customConditions` in TypeScript and `conditions` in Angular's build options) and `preserveSymlinks: true`, as for `@ssv/ngx.*`.

The hoisted `libs/*` workspace keeps package dependencies out of the library folder, so linked source uses the app's RxJS and SignalR. The published package exposes built JavaScript and declarations; its manifest omits the source condition.