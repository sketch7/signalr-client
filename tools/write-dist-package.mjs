import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { checkDistPackage } from "./check-dist-package.mjs";

const manifest = JSON.parse(await readFile(new URL("../libs/signalr-client/package.json", import.meta.url), "utf8"));
for (const field of ["scripts", "devDependencies", "packageManager", "volta", "versionSuffix", "private", "engines"]) {
	delete manifest[field];
}
for (const conditions of Object.values(manifest.exports)) {
	delete conditions["@ssv/source"];
	for (const condition of Object.keys(conditions)) {
		conditions[condition] = conditions[condition].replace(/^\.\/dist\//, "./");
	}
}
manifest.main = "./index.js";
manifest.types = "./index.d.ts";
await checkDistPackage(manifest, fileURLToPath(new URL("../dist/libs/signalr-client/", import.meta.url)));
const output = `${JSON.stringify(manifest, null, 2)}\n`;
await writeFile(new URL("../dist/libs/signalr-client/package.json", import.meta.url), output);