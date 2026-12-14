import { defineConfig } from "tsdown";

export default defineConfig({
	entry: { index: "src/index.ts", testing: "src/lib/testing/index.ts" },
	format: ["esm"],
	dts: true,
	deps: { neverBundle: ["rxjs", "@microsoft/signalr"], onlyBundle: [] },
	tsconfig: "tsconfig.lib.json",
	outDir: "../../dist/libs/signalr-client",
	platform: "neutral",
	target: "es2022",
	copy: ["README.md", "../../LICENSE"],
	onSuccess: "node ../../tools/write-dist-package.mjs",
});