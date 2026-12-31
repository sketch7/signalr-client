---
name: arcane-branch-review
description: "Use when a branch or PR in an Arcane repo is ready and needs an independent final review, or when the user asks to review this branch/PR, address its review comments, or check it before merge."
---

# Arcane Branch Review

Run this once the implementation is complete and its gates pass. The goal is a second pair of
eyes that improves the change, not a rubber stamp.

## 1. Get an independent review

Use `superpowers:requesting-code-review` to dispatch a reviewer that has not seen the
implementation session, with the branch diff against its base and the PR description. Read the
existing PR review comments too. Evaluate both with `superpowers:receiving-code-review`: verify
each point before acting and push back on the ones that are wrong.

## 2. Checklist

Cover each item and note which ones do not apply:

- **Review comments** — address open PR comments, or reply with the reason for not changing.
- **Typing and simplification** — better types or inference, removing casts and redundant
  annotations, simpler control flow. Follow `arcane-ts` or `arcane-dotnet-conventions`.
- **Docs** — READMEs, feature docs, TSDoc and skills reflect the change. See `arcane-docs-style`.
- **Performance** — prefer simplicity; flag a cost only when it sits on a hot path.
- **Leftovers** — debug code, dead branches, unused exports, TODOs and stale comments. Keep a
  small extra utility if it is reusable and works.
- **Code this change makes redundant** — existing code elsewhere that the feature replaces.
  Propose removing it, usually as a follow-up, and ask the user before doing it.
- **Vertical slice** — new code sits in its feature slice with the files that change together,
  not spread across technical layers.
- **File consolidation** — small related files that would read better merged.
- **Tests** — remove tests that only duplicate coverage elsewhere or test internals, simplify
  verbose ones, and add missing ones at module boundaries. See `arcane-testing-principles`.
- **DataStore core** (`arcane.dotnet`) — run the core change checklist of `arcane-dotnet-datastore-extensibility`, and flag unit
  tests that the League integration tests already cover.

## 3. Report

Group findings as fix now, recommend, or follow-up, with a short reason for each. Apply clear
fixes within the branch's scope. Ask the user about anything that changes behaviour, removes
existing code, or widens scope, and give your recommendation with each question. Rerun the
affected gates from `arcane-dev-loop` after the fixes.
