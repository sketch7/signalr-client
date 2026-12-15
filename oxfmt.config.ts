import { defineConfig } from "oxfmt";

export default defineConfig({
	useTabs: true,
	semi: true,
	singleQuote: false,
	trailingComma: "all",
	arrowParens: "avoid",
	bracketSameLine: true,
	bracketSpacing: true,
	sortPackageJson: false,
	sortImports: {
		groups: [
			["side_effect", "builtin", "external"],
			["parent", "sibling", "index"],
		],
		newlinesBetween: true,
	},
	ignorePatterns: [
		"dist/**",
		"coverage/**",
		"*.lock",
		"pnpm-lock.yaml",
		".superpowers",
		".codebase-memory",
		".worktrees",
		// Installed skills are managed by the Skills CLI; only the authored skill is formatted.
		".agents/skills/*",
		"!.agents/skills/ssv-signalr-client",
		"skills-lock.json",
	],
	overrides: [
		{
			files: ["**/*.json", "**/*.jsonc", "**/*.md"],
			options: {
				useTabs: false,
				tabWidth: 2,
			},
		},
	],
});