import { defineConfig } from "oxlint";

export default defineConfig({
	options: {
		typeAware: true,
		typeCheck: true,
	},
	plugins: ["typescript", "import", "oxc", "unicorn"],
	categories: {
		correctness: "error",
	},
	rules: {
		"typescript/array-type": "error",
		"typescript/consistent-type-assertions": "error",
		"typescript/consistent-type-definitions": "error",
		"typescript/explicit-member-accessibility": [
			"error",
			{
				accessibility: "no-public",
			},
		],
		"typescript/no-inferrable-types": "error",
		"typescript/no-shadow": "error",
		"typescript/no-unused-expressions": [
			"error",
			{
				allowTernary: true,
			},
		],
		"typescript/no-wrapper-object-types": "error",
		"typescript/prefer-for-of": "error",
		eqeqeq: ["error", "smart"],
		curly: "error",
		"guard-for-in": "error",
		"no-bitwise": "error",
		"no-caller": "error",
		"no-debugger": "error",
		"no-eval": "error",
		"no-new-wrappers": "error",
		"no-throw-literal": "error",
		"no-var": "error",
		"object-shorthand": "error",
		"prefer-const": "error",
		"prefer-template": "error",
		radix: "error",
		"import/no-duplicates": "error",
		"import/no-self-import": "error",
		"import/no-absolute-path": "error",
		"import/no-cycle": [
			"error",
			{
				maxDepth: 2,
			},
		],
		"no-empty": "error",
		"no-empty-function": [
			"error",
			{
				allow: ["constructors"],
			},
		],
		"no-redeclare": "error",
		"grouped-accessor-pairs": ["error", "getBeforeSet"],
	},
	ignorePatterns: ["dist/**", "coverage/**", "node_modules/**", ".nx/**"],
	overrides: [
		{
			files: ["**/*.spec.ts"],
			plugins: ["typescript", "import", "oxc", "unicorn", "vitest"],
		},
	],
});