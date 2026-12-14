import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { checkDistPackage } from "./check-dist-package.mjs";

test("dist manifest validates built files and rejects broken registry exports", async () => {
	const directory = await mkdtemp(join(tmpdir(), "signalr-manifest-"));
	try {
		await writeFile(join(directory, "index.js"), "export {};");
		await writeFile(join(directory, "index.d.ts"), "export {};");
		const manifest = {
			type: "module",
			main: "./index.js",
			types: "./index.d.ts",
			exports: { ".": { types: "./index.d.ts", default: "./index.js" } },
		};
		await checkDistPackage(manifest, directory);
		for (const field of ["scripts", "devDependencies", "packageManager", "volta", "versionSuffix", "private", "nx"]) {
			await assert.rejects(checkDistPackage({ ...manifest, [field]: {} }, directory), /workspace field/);
		}
		await assert.rejects(checkDistPackage({ ...manifest, engines: { node: ">=24" } }, directory), /toolchain engines/);
		await assert.rejects(checkDistPackage({ ...manifest, main: undefined }, directory), /legacy main/);
		await assert.rejects(checkDistPackage({ ...manifest, types: undefined }, directory), /legacy types/);
		await assert.rejects(checkDistPackage({ ...manifest, type: "commonjs" }, directory), /must be ESM/);
		await assert.rejects(checkDistPackage({ ...manifest, exports: { ".": { "@ssv/source": "./index.js" } } }, directory), /must not contain/);
		await assert.rejects(checkDistPackage({ ...manifest, exports: { ".": "./missing.js" } }, directory), /ENOENT/);
		await assert.rejects(checkDistPackage({ ...manifest, exports: { ".": "../index.js" } }, directory), /must be relative/);
		await assert.rejects(checkDistPackage({ ...manifest, exports: { ".": "./../index.js" } }, directory), /escapes dist/);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});