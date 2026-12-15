# Arcane worktree setup

## 2a. Worktrees live in `.worktrees/` at the repo root — watch sibling-relative links

Create worktrees project-local, under `.worktrees/<branch>/` at the repo root (e.g. for
`arcane.ngx`, `sketch7.arcane.ngx/.worktrees/feature/ts-strict-rollout/`) — this is what
`superpowers:using-git-worktrees` and native `EnterWorktree`-style tools already default to, keeps
every worktree contained under the repo it belongs to, and stays out of the shared `s:\git\`
parent folder.

Several repos resolve sibling dependencies as relative paths — `ArcaneLibsLinkPath`/`ArcaneLinkPath` in .NET repos (see
`arcane-dotnet-sibling-linking`) and `link:../sketch7.arcane.ngx/...` overrides in ngx-consumer
`pnpm-workspace.yaml` (see `arcane-ngx-workspace-linking`). A worktree under `.worktrees/<branch>/`
changes where that path resolves. Check the path from the directory that declares it.

For a dependency whose declaration uses one fixed `../../sibling` shape and whose worktree directory
has one path segment, fix it once per sibling repo by adding a symlink directly under `.worktrees/`
(a sibling of the branch folders, not inside one) named after the sibling repo, pointing at the real
sibling checkout:

```bash
# from the repo root, one-time setup
ln -s ../../sketch7.arcane.dotnet .worktrees/sketch7.arcane.dotnet   # .NET repos
ln -s ../../sketch7.arcane.ngx    .worktrees/sketch7.arcane.ngx      # ngx consumers
```

Resolve the dependency path from its declaring file or tool's actual base directory. Use the
shared symlink only if the resulting path points to that exact alias. Confirm `.worktrees/` is
ignored so the symlink stays out of commits.

Branch names such as `feature/demo` add another path segment, and repositories such as Cosmowrench
combine `../sibling`, `../../sibling`, and AppHost paths. Use §2b for those cases; do not guess a
shared symlink location.

## 2b. Materialize relative project links for a worktree

Use the [worktree links script](../scripts/setup-worktree-links.mjs) in this skill when a repo has a committed
`.arcane/worktree-links.yml` manifest. It creates directory junctions on Windows and directory
symlinks elsewhere at the exact aliases declared by the repo; it never edits `package.json`, pnpm
config, MSBuild files, or the target checkout. Node.js is the only runtime dependency.

Run the helper from the main checkout. The commands below assume a project-level install under
`.agents/skills/`. For a global install, use the script path relative to the loaded skill instead.

Use this command to set up every nested worktree.

```powershell
node .agents/skills/arcane-git-workflow/scripts/setup-worktree-links.mjs --all-worktrees
```

Or set up one worktree and preview the changes first:

```powershell
node .agents/skills/arcane-git-workflow/scripts/setup-worktree-links.mjs --worktree-path .worktrees/feature/cosmowrench-e2e --what-if
node .agents/skills/arcane-git-workflow/scripts/setup-worktree-links.mjs --worktree-path .worktrees/feature/cosmowrench-e2e
```

A [sample manifest](worktree-links.example.yml) is available. A single required alias looks like this.

```yaml
version: 1
links:
  - alias: ../sketch7.arcane.hexgate
    target: ../sketch7.arcane.hexgate
    required: true
```

`target` is relative to the real checkout root that owns the manifest. `alias` is relative to the
nested worktree root, so it can point above the worktree when an existing `../` or `../../` project
reference expects that location. `required: false` reports a warning instead of failing when an
optional sibling is not checked out. The script is idempotent and refuses to replace a real file or
directory, or to retarget an existing link silently.

When removing a worktree, remove only the aliases described by its manifest:

```powershell
node .agents/skills/arcane-git-workflow/scripts/setup-worktree-links.mjs --worktree-path .worktrees/feature/cosmowrench-e2e --remove
```

Archives provides an `ssv.cli` job in the `ssv/arcane` config for repos with manifests. After configuring `ssv` as described in `ssv-cli/README.md`, run:

```bash
ssv mass-exec ssv/arcane -j worktree-links
```

That command runs the Node helper in every configured repo, skips repos without a manifest, and
materializes links only for worktrees already registered with Git. It does not create or remove Git
worktrees.

For Cosmowrench or Blueprint E2E, run the setup for both the client worktree and any Hexgate
worktree. The client manifest provides the `../sketch7.arcane.hexgate` alias used by `pn dev`
and the E2E launcher; the Hexgate manifest provides root-level aliases for the AppHost's sibling
project metadata. A fresh Node worktree still needs its own `pnpm install` after the aliases exist.
