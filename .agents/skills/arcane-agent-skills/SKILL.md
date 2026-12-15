---
name: arcane-agent-skills
description: "Use when finding, installing, or updating shared Arcane skills with the Skills CLI or looking up which repository owns a skill."
---

# Arcane Agent Skills

Install shared Arcane skills from their source repositories with the [Skills CLI](https://skills.sh).
The CLI can use existing Git credentials for private repositories.

## Where each skill lives

Read the [Arcane skill index](references/skill-index.md) for the source repository and scope of each
shared skill. See `arcane-skill-authoring` when deciding where a new skill belongs.

## Install a skill into a repo

Use the source repository from the index. Pass one or more skill names.

```bash
npx skills add sketch7/arcane.archives --skill <name> --agent '*' -y
```

Install related skills together when a workflow spans them.

- .NET DataStore: `arcane-dotnet-datastore` plus the consumption and extensibility routes you need.
- Entity generation: `arcane-entitymeta` plus `arcane-dotnet-entitymeta` or `arcane-ngx-entitymeta`.
  For Angular generator commands, add `arcane-ngx-entity-store`.

Commit the source files under `.agents/skills/<name>/` and the entry in `skills-lock.json` when the
repo shares skills with teammates or CI. Ignore the generated `.claude/skills/` and `agent/` paths.
After cloning, run `npx skills experimental_install` if a runner needs its agent-specific paths
restored.

## Update after a shared skill changes

```bash
npx skills update
```

Review the diff and commit it, same as any other dependency bump.

## Install every Arcane skill globally instead (all repos, one machine, nothing to commit)

Use `-g` for personal installs available across projects on the current machine.

```bash
npx skills add sketch7/arcane.archives --skill '*' --agent '*' -g -y
npx skills add sketch7/arcane.ngx --skill arcane-ngx-library-conventions --agent '*' -g -y
npx skills update -g
```

Use `npx skills ls -g` to inspect what is installed.

## Adding a new shared skill

See `arcane-skill-authoring` for the full authoring workflow (naming, directory/frontmatter
structure, house style, testing, registration checklist) — read it before writing a new
`SKILL.md`. Once it's written, add a row to the linked skill index so other repos know where to install
it from.
