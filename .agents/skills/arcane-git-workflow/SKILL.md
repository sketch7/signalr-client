---
name: arcane-git-workflow
description: "Use when branching, committing, opening or stacking PRs, merging, or creating Git worktrees in an Arcane repo, including sibling project links."
---

# Arcane Git Workflow

## 1. Scope and main

Apply these conventions to the Git actions the user requested. A file edit or review can stay
in the current checkout. Start with `git status --short --branch` and preserve unrelated changes.
When preparing an authorized commit or PR, use a feature branch by default. A direct push to
`main` requires explicit authorization for that change because it can run release or deployment
workflows. Check the repo's instructions and current branch settings before publishing.

### Model choice

Use the current session for quick Git commands. When delegation is available and permitted,
prefer a lightweight model for bounded, read-only work such as summarizing a diff, drafting a PR
title or body, or reporting branch status. Use the Claude Code `haiku` alias or a Codex Luna model
listed by the current runner, such as `gpt-6-luna`. Give the helper the relevant diff and request,
plus `arcane-conventional-commit` for title or commit wording. Continue inline if the model is
unavailable or delegation would cost more than the task.

The primary agent verifies the result and owns branch/base decisions, commits, pushes, PR changes,
rebases, merges, and cleanup within the user's authorization. Check the actual Git state before
acting on a helper's output. Skills discovery is portable, so choose models in the runner's task or
subagent settings. See the [Claude Code model settings](https://code.claude.com/docs/en/sub-agents)
and [Codex model settings](https://learn.chatgpt.com/docs/agent-configuration/subagents).

## 2. Branch and PR base

| Change                        | Start branch from       | Open PR against |
| ----------------------------- | ----------------------- | --------------- |
| Independent                   | Current upstream `main` | `main`          |
| Depends on an unmerged branch | Verified parent tip     | Parent branch   |

Retarget a dependent PR to `main` after its parent merges if GitHub has not already retargeted it.
When the parent changes before merge, bring the follow-up up to date. Check for shared work before
rebasing or rewriting a published branch.

Use `gh stack` when installed and the requested change authorizes operating on the affected layers.
Inspect the stack first since submit and push can update multiple branches. Check the local
extension's help for options. For example, for a stack you already intend to submit, use
`gh stack init <parent> <child>` and `gh stack submit --auto`. New PRs default to drafts in
non-interactive mode. When only the follow-up should publish, use
`gh pr create --base <parent> --head <child>` after verifying that the parent is available on the remote and publishing the child branch.
If the parent is local-only, surface the blocker before publishing it.

For multi-part library work with linked apps, stack the library parts and keep one linked draft PR
per consumer app until the last required library part publishes. See `arcane-ngx-workspace-linking`.

### 2a–2b. Worktrees and sibling links

Create worktrees under `.worktrees/<branch>/` and check that the directory is ignored. If the
checkout uses sibling-relative pnpm, MSBuild, or Aspire paths, read
[worktree setup](references/worktrees.md) for alias resolution and the manifest helper.

## 3. Branch names

Use `feature/<short-kebab-case>` by default. Use `fix/`, `chore/`, or `ci/` for changes
whose scope matches that prefix.

## 4. Commit and PR wording

Use `arcane-conventional-commit` for titles and commit messages. Inspect the staged diff before
committing and verify the PR diff covers the intended change before publishing.

## 5. PR readiness, merge, and cleanup

- Keep WIP PRs and consumer PRs that link unpublished packages in draft. The shared
  `node-ci.yml` and `dotnet-ci.yml` default to skipping draft PRs. Check caller overrides and
  `ready_for_review` triggers. Report skipped checks as skipped. Mark a PR ready once it is
  expected to pass and the request authorizes changing its status.
- Let the library merge trigger its publish workflow. A consumer can remove its sibling link
  once the required package version is available.
- Before marking a PR ready, delete the superpowers plan files it added, such as
  `docs/superpowers/plans/`, since they are stale once implemented. Keep a spec or handoff only
  while it still describes current or pending work; remove it otherwise.
- Merge through the PR when authorized. Default to squash when the repo permits it and the
  individual commits do not need to be preserved.
- When the user approves a merge and other PRs depend on it, such as consumer apps linked to a
  library or repos installing changed skills, merge in dependency order:
  1. Merge the skills PR first, if any, then update the installed skills in the dependent repos.
  2. Merge the library PRs and let their publish workflows finish.
  3. Update the dependent PRs in parallel with one lightweight subagent per repo (see
     [Model choice](#1-scope-and-main), medium effort): replace sibling links with the published
     version, push, and watch CI until green. The primary agent reviews each result and merges.
- Check whether the repo deletes merged branches automatically before deleting a remote ref.
  Verify the PR merged and the local tree is clean before removing the worktree or local branch.
  Use `git fetch --prune` to clear stale remote-tracking refs.
