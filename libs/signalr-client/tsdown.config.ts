import { defineConfig } from "tsdown";

export default defineConfig({
	entry: { index: "src/index.ts", testing: "src/lib/testing/index.ts" },
	format: ["esm"],
	dts: true,
	deps: { neverBundle: ["rxjs", "@microsoft/signalr"], onlyBundle: [] },
	tsconfig: "tsconfig.lib.json",
	outDir: "dist",
	platform: "neutral",
	target: "es2022",
	exports: { devExports: "@ssv/source" },
	publint: { level: "suggestion" },
	attw: { profile: "esm-only", level: "error" },
	failOnWarn: true,
});