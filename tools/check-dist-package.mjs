import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { resolve, sep } from "node:path";

export async function checkDistPackage(manifest, directory) {
	assert.equal(manifest.type, "module", "Published package must be ESM");
	assert.ok(!JSON.stringify(manifest).includes("@ssv/source"), "Published package must not contain @ssv/source");
	assert.ok(manifest.exports?.["."], "Published package must export its main entry");
	assert.ok(!("engines" in manifest), "Published package must not contain toolchain engines");
	for (const field of ["scripts", "devDependencies", "packageManager", "volta", "versionSuffix", "private", "nx"]) {
		assert.ok(!(field in manifest), `Published package must not contain workspace field: ${field}`);
	}
	assert.equal(manifest.main, "./index.js", "Published package must provide legacy main");
	assert.equal(manifest.types, "./index.d.ts", "Published package must provide legacy types");
	const root = resolve(directory);
	async function checkExports(value) {
		if (typeof value === "string") {
			assert.ok(value.startsWith("./"), `Export must be relative: ${value}`);
			const path = resolve(root, value);
			assert.ok(path.startsWith(`${root}${sep}`), `Export escapes dist: ${value}`);
			assert.ok((await stat(path)).isFile(), `Export must point at a file: ${value}`);
		} else {
			assert.ok(value && typeof value === "object", "Export must be a path or conditions object");
			for (const child of Object.values(value)) {
				await checkExports(child);
			}
		}
	}
	await checkExports(manifest.exports);
	await checkExports(manifest.main);
	await checkExports(manifest.types);
}