---
name: arcane-ci-cd-workflows
description: "Use when editing Arcane CI, CD, or release workflows, changing a reusable workflow pin, or investigating a skipped publication or deployment."
---

# Arcane CI/CD Workflows

No Arcane repo hand-rolls build/test/publish/deploy logic — every workflow is a thin `uses:`
wrapper around reusable workflows in `sketch7/.github` and, for deployable apps, `arcane.hexgate`.
Don't copy YAML from this page; copy from the reference caller for your track and diff against it.

## Two tracks

| Repo produces                           | Workflow files           | Publisher                                                                                        | Reference caller                                     |
| --------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| A published NuGet/npm **package**       | `ci.yml` + `cd.yml`      | `sketch7/.github`'s `dotnet-publish.yml`/`node-publish.yml`                                      | `arcane.dotnet`, `arcane.ngx` (`cd.yml`)             |
| A deployed **app/service** (image only) | `ci.yml` + `release.yml` | `arcane.hexgate`'s `release-dotnet-app.yml` (APIs) / `release-dotnet-fe-app.yml` (SSR frontends) | `arcane.vault` (API), `arcane.blueprint.client` (FE) |

Both tracks share the same release jobs after the publisher:

```
publish → prepare-release   (main push only: opens/updates release/v{base} → v{major} PR)
        → create-release    (tags + GitHub Release; outputs is-latest, update-channels)
            → bump-main     (only when is-latest — an older-major hotfix never bumps main)
            → channels-and-deploy   (apps only: hexgate's app-deploy.yml)
```

`app-deploy.yml` owns the floating image tags (`v1-rc`, `v2`, `latest`, preview channels) and the
`app-release` dispatch to `arcane.hexgate`'s `deploy.yml`. The publisher never dispatches, and
there are no Docker SHA-alias tags — exact version tags are immutable. Full release semantics
(RC→stable digest reuse, `promote: false`, deploy-on-main/stable policy) live in `arcane.hexgate`'s
`README.md` → "Per-App CI/CD".

## Pinned tags (current)

| Workflow source                          | Tag                                 |
| ---------------------------------------- | ----------------------------------- |
| `sketch7/.github` CI + publish           | `@dotnet-libs-v3` / `@node-libs-v3` |
| `sketch7/.github` release jobs           | `@release-v2`                       |
| `arcane.hexgate` app publishers + deploy | `@ci-v1`                            |

All are floating tags, force-moved by each repo's `update-tags.yml` on push to `main`. Never pin
`@main` or a feature branch in a merged caller. When this table and the reference callers
disagree, the callers win — fix this table.

## Triggers

- **`ci.yml`** runs on PRs into `main`/`v*` (and the `workflow` scratch branch) — not on `main`
  pushes. PRs are the only test gate.
- **`cd.yml`/`release.yml`** runs on push to `main` (RC/prerelease) and `v*` (stable, from merging
  the release PR), plus `workflow_dispatch` for manual previews (apps: `channel: demo|preview`,
  optional `deploy`; packages: `publish`/`force-prerelease`), and packages also publish from the
  `workflow` branch. App publishers compile but don't re-run tests.
- `arcane.cosmowrench` adds a Hexgate E2E gate (`hexgate-e2e.yml`) before release and deploys
  stable only — copy `blueprint.client` for a plain frontend.
- Callers set non-canceling repo-wide `concurrency` so releases serialize.

## Debugging "push to main didn't publish/deploy"

- **Nothing ran**: the commit only touched `paths-ignore` paths (`**.md`, `.agents/**`,
  `skills-lock.json`, …) — expected, not a bug.
- **Publish failed at version preflight**: that version's release already completed; conflicting
  exact tags fail rather than overwrite. Incomplete publications resume on re-run.
- **Published but not deployed**: check the caller's `deploy-on-main`/`deploy-on-stable` inputs
  (cosmowrench API/client deploy stable only) and the `channels-and-deploy` `if:` — superseded
  releases don't move channels.
- **Behaves like an old workflow version**: the caller's `@tag` is stale vs. the table above, or
  the tag-mover hasn't run since the merge.
- **Wrong track**: an app repo with a `cd.yml` calling `*-publish.yml` (or a package repo calling
  hexgate) was scaffolded from the wrong template.

## Related

`arcane.hexgate`'s `README.md` ("Per-App CI/CD") and `deploy.yml` for the deploy end;
`sketch7.github`'s `CLAUDE.md` for every `sketch7/.github` workflow's input/secret contract.
