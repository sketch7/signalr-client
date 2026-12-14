const { withNx } = require("@nx/rollup/with-nx");

// These options were migrated by @nx/rollup:convert-to-inferred from project.json
const configValues = {
	default: {
		main: "./src/index.ts",
		outputPath: "dist",
		tsConfig: "./tsconfig.lib.json",
		compiler: "tsc",
		project: "./package.json",
		format: ["cjs", "esm"],
		assets: [
			{
				glob: "./README.md",
				input: ".",
				output: ".",
			},
		],
	},
	production: {
		optimization: true,
		sourceMap: false,
		namedChunks: false,
		extractLicenses: true,
		vendorChunk: false,
	},
};

// Determine the correct configValue to use based on the configuration
const nxConfiguration = process.env.NX_TASK_TARGET_CONFIGURATION ?? "default";

const options = {
	...configValues.default,
	...configValues[nxConfiguration],
};

const config = withNx(options, {
	// Provide additional rollup configuration here. See: https://rollupjs.org/configuration-options
	// e.g.
	// output: { sourcemap: true },
});

module.exports = config;
