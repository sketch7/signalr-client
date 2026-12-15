#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import {
	existsSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	readlinkSync,
	realpathSync,
	symlinkSync,
	unlinkSync,
} from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import process from "node:process";

const BOOLEAN_OPTIONS = new Set([
	"all-worktrees",
	"include-main-checkout",
	"remove",
	"skip-missing-manifest",
	"what-if",
	"help",
]);
const OPTION_ALIASES = new Map([
	["all-worktrees", "all-worktrees"],
	["allworktrees", "all-worktrees"],
	["include-main-checkout", "include-main-checkout"],
	["includemaincheckout", "include-main-checkout"],
	["manifest-path", "manifest-path"],
	["manifestpath", "manifest-path"],
	["repo-root", "repo-root"],
	["reporoot", "repo-root"],
	["remove", "remove"],
	["skip-missing-manifest", "skip-missing-manifest"],
	["skipmissingmanifest", "skip-missing-manifest"],
	["what-if", "what-if"],
	["whatif", "what-if"],
	["dry-run", "what-if"],
	["dryrun", "what-if"],
	["worktree-path", "worktree-path"],
	["worktreepath", "worktree-path"],
	["help", "help"],
]);

function printHelp() {
	console.log(`Usage: node setup-worktree-links.mjs [options]

Options:
  --worktree-path <path>       Configure one worktree instead of the current directory.
  --repo-root <path>           Override the checkout root used for manifest targets.
  --manifest-path <path>       Manifest path, relative to the checkout root by default.
  --all-worktrees              Configure every registered worktree except the main checkout.
  --include-main-checkout      Include the main checkout when selecting all worktrees.
  --remove                     Remove only matching links declared by the manifest.
	--skip-missing-manifest      Exit successfully when the checkout has no manifest.
  --what-if                    Print changes without modifying the filesystem.
  --help                       Show this help.

The manifest is discovered at .arcane/worktree-links.yml or worktree-links.yml.`);
}

function parseArguments(argumentsList) {
	const options = {
		allWorktrees: false,
		includeMainCheckout: false,
		manifestPath: undefined,
		repoRoot: undefined,
		remove: false,
		skipMissingManifest: false,
		whatIf: false,
		worktreePath: undefined,
	};

	for (let index = 0; index < argumentsList.length; index++) {
		const argument = argumentsList[index];
		if (argument === "--") {
			throw new Error("Unexpected argument separator '--'.");
		}
		if (!argument.startsWith("-")) {
			throw new Error(`Unexpected argument '${argument}'.`);
		}

		const optionText = argument.replace(/^-+/, "");
		const separatorIndex = optionText.indexOf("=");
		const rawName = separatorIndex === -1 ? optionText : optionText.slice(0, separatorIndex);
		const optionName = OPTION_ALIASES.get(rawName.toLowerCase());
		if (!optionName) {
			throw new Error(`Unknown option '${argument}'.`);
		}

		if (BOOLEAN_OPTIONS.has(optionName)) {
			if (separatorIndex !== -1) {
				throw new Error(`Boolean option '${argument}' cannot have a value.`);
			}
			options[optionProperty(optionName)] = true;
			continue;
		}

		const value =
			separatorIndex === -1 ? argumentsList[++index] : optionText.slice(separatorIndex + 1);
		if (!value || value.startsWith("-")) {
			throw new Error(`Option '${argument}' requires a value.`);
		}
		options[optionProperty(optionName)] = value;
	}

	if (options.help) {
		return options;
	}
	if (options.allWorktrees && options.worktreePath) {
		throw new Error("--all-worktrees cannot be combined with --worktree-path.");
	}

	return options;
}

function optionProperty(optionName) {
	return optionName.replace(/-([a-z])/g, (_, character) => character.toUpperCase());
}

function fullPath(path) {
	return resolve(path);
}

function samePath(left, right) {
	const normalizedLeft = fullPath(left).replace(/[\\/]$/, "");
	const normalizedRight = fullPath(right).replace(/[\\/]$/, "");
	if (process.platform === "win32") {
		return normalizedLeft.toLowerCase() === normalizedRight.toLowerCase();
	}
	return normalizedLeft === normalizedRight;
}

function runGit(path, argumentsList) {
	try {
		const output = execFileSync("git", ["-C", path, ...argumentsList], {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "pipe"],
		});
		const value = output.trim();
		if (!value) {
			throw new Error("returned no output");
		}
		return value;
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		throw new Error(`git ${argumentsList.join(" ")} failed for '${path}': ${detail}`);
	}
}

function getGitWorktreeRoot(path) {
	return fullPath(runGit(path, ["rev-parse", "--show-toplevel"]));
}

function getGitSourceRoot(worktreeRoot) {
	const commonDirectory = runGit(worktreeRoot, ["rev-parse", "--git-common-dir"]);
	const absoluteCommonDirectory = isAbsolute(commonDirectory)
		? commonDirectory
		: resolve(worktreeRoot, commonDirectory);
	return dirname(fullPath(absoluteCommonDirectory));
}

function stripYamlComment(line) {
	let quote;
	for (let index = 0; index < line.length; index++) {
		const character = line[index];
		if (character === "'" || character === '"') {
			quote = quote === character ? undefined : (quote ?? character);
		}
		if (character === "#" && !quote && (index === 0 || /\s/.test(line[index - 1]))) {
			return line.slice(0, index);
		}
	}
	return line;
}

function yamlValue(value) {
	const trimmed = value.trim();
	if (trimmed.length >= 2) {
		const first = trimmed[0];
		const last = trimmed.at(-1);
		if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
			return trimmed.slice(1, -1);
		}
	}
	return trimmed;
}

function readLinkManifest(manifestPath) {
	const links = [];
	let current;
	let version;
	let inLinks = false;
	const lines = readFileSync(manifestPath, "utf8").split(/\r?\n/);

	for (const [index, rawLine] of lines.entries()) {
		const lineNumber = index + 1;
		const line = stripYamlComment(rawLine).trim();
		if (!line) {
			continue;
		}

		const versionMatch = /^version:\s*(\d+)\s*$/.exec(line);
		if (versionMatch) {
			version = Number(versionMatch[1]);
			continue;
		}
		if (line === "links:") {
			inLinks = true;
			continue;
		}
		if (!inLinks) {
			throw new Error(
				`Unsupported manifest content at ${manifestPath}:${lineNumber}. Expected 'version:' or 'links:'.`,
			);
		}

		const inlineAliasMatch = /^-\s*alias:\s*(.+)$/.exec(line);
		if (inlineAliasMatch) {
			if (current) {
				links.push(current);
			}
			current = { alias: yamlValue(inlineAliasMatch[1]) };
			continue;
		}
		if (line === "-") {
			if (current) {
				links.push(current);
			}
			current = {};
			continue;
		}

		const propertyMatch = /^(alias|target|required):\s*(.+)$/.exec(line);
		if (!propertyMatch) {
			throw new Error(
				`Unsupported manifest content at ${manifestPath}:${lineNumber}. Supported link properties are alias, target, and required.`,
			);
		}
		if (!current) {
			throw new Error(
				`Manifest property '${propertyMatch[1]}' has no link item at ${manifestPath}:${lineNumber}.`,
			);
		}
		if (propertyMatch[1] in current) {
			throw new Error(
				`Manifest property '${propertyMatch[1]}' is repeated at ${manifestPath}:${lineNumber}.`,
			);
		}
		current[propertyMatch[1]] = yamlValue(propertyMatch[2]);
	}

	if (current) {
		links.push(current);
	}
	if (version !== undefined && version !== 1) {
		throw new Error(
			`Unsupported worktree-link manifest version '${version}' in '${manifestPath}'.`,
		);
	}
	if (links.length === 0) {
		throw new Error(`Worktree-link manifest '${manifestPath}' does not contain any links.`);
	}

	return links.map(link => {
		if (!link.alias || !link.target) {
			throw new Error(
				`Every worktree link in '${manifestPath}' must define alias and target.`,
			);
		}
		let required = true;
		if (link.required !== undefined) {
			if (link.required !== "true" && link.required !== "false") {
				throw new Error(
					`The required value '${link.required}' in '${manifestPath}' is not true or false.`,
				);
			}
			required = link.required === "true";
		}
		return { alias: link.alias, target: link.target, required };
	});
}

function resolveManifestPath(sourceRoot, requestedPath, skipMissingManifest) {
	if (requestedPath) {
		const manifestPath = isAbsolute(requestedPath)
			? requestedPath
			: resolve(sourceRoot, requestedPath);
		if (!existsSync(manifestPath)) {
			throw new Error(`Worktree-link manifest '${manifestPath}' does not exist.`);
		}
		return fullPath(manifestPath);
	}

	for (const candidate of [
		resolve(sourceRoot, ".arcane/worktree-links.yml"),
		resolve(sourceRoot, "worktree-links.yml"),
	]) {
		if (existsSync(candidate)) {
			return fullPath(candidate);
		}
	}
	if (skipMissingManifest) {
		return undefined;
	}
	throw new Error(
		`No worktree-link manifest found under '${sourceRoot}'. Add '.arcane/worktree-links.yml' or pass --manifest-path.`,
	);
}

function getWorktreeRoots(sourceRoot, requestedPath, options) {
	if (options.allWorktrees) {
		const roots = [];
		const worktreeList = runGit(sourceRoot, ["worktree", "list", "--porcelain"]);
		for (const line of worktreeList.split(/\r?\n/)) {
			const match = /^worktree (.+)$/.exec(line);
			if (!match) {
				continue;
			}
			const candidate = fullPath(match[1]);
			if (
				(options.includeMainCheckout || !samePath(candidate, sourceRoot)) &&
				!roots.some(root => samePath(root, candidate))
			) {
				roots.push(candidate);
			}
		}
		return roots;
	}

	const selectedPath = requestedPath ? resolve(process.cwd(), requestedPath) : process.cwd();
	const root = getGitWorktreeRoot(selectedPath);
	if (samePath(root, sourceRoot) && !options.includeMainCheckout) {
		throw new Error(
			`'${root}' is the main checkout. Pass a nested worktree path, use --all-worktrees, or add --include-main-checkout.`,
		);
	}
	return [root];
}

function existingItem(path) {
	try {
		return lstatSync(path);
	} catch {
		return undefined;
	}
}

function resolvedLinkTarget(path) {
	try {
		return fullPath(realpathSync.native(path));
	} catch {
		try {
			return fullPath(resolve(dirname(path), readlinkSync(path)));
		} catch {
			return undefined;
		}
	}
}

function comparablePath(path) {
	try {
		return fullPath(realpathSync.native(path));
	} catch {
		return fullPath(path);
	}
}

function assertLinkTargetMatches(aliasPath, targetPath, action) {
	const actualTarget = resolvedLinkTarget(aliasPath);
	if (!actualTarget || !samePath(comparablePath(actualTarget), comparablePath(targetPath))) {
		throw new Error(
			`Refusing to ${action} worktree link '${aliasPath}' because it points to '${actualTarget ?? "an unresolved target"}', not '${targetPath}'.`,
		);
	}
}

function setWorktreeLink(worktreeRoot, sourceRoot, link, options) {
	if (isAbsolute(link.alias)) {
		throw new Error(`Link alias '${link.alias}' must be relative to the worktree.`);
	}

	const aliasPath = fullPath(resolve(worktreeRoot, link.alias));
	const targetPath = fullPath(
		isAbsolute(link.target) ? link.target : resolve(sourceRoot, link.target),
	);
	if (samePath(aliasPath, worktreeRoot)) {
		throw new Error(`Link alias '${link.alias}' resolves to the worktree root.`);
	}

	const existing = existingItem(aliasPath);
	if (options.remove) {
		if (!existing) {
			return;
		}
		if (!existing.isSymbolicLink()) {
			throw new Error(`Refusing to remove real directory or file '${aliasPath}'.`);
		}
		assertLinkTargetMatches(aliasPath, targetPath, "remove");
		if (options.whatIf) {
			console.log(`Would remove ${aliasPath}`);
		} else {
			unlinkSync(aliasPath);
			console.log(`Removed ${aliasPath}`);
		}
		return;
	}

	if (!existsSync(targetPath)) {
		if (link.required) {
			throw new Error(`Required worktree link target '${targetPath}' does not exist.`);
		}
		console.warn(
			`Optional worktree link target '${targetPath}' does not exist; skipping '${aliasPath}'.`,
		);
		return;
	}
	if (!lstatSync(targetPath).isDirectory()) {
		throw new Error(`Worktree link target '${targetPath}' is not a directory.`);
	}

	if (existing) {
		if (!existing.isSymbolicLink()) {
			throw new Error(`Refusing to replace real directory or file '${aliasPath}'.`);
		}
		assertLinkTargetMatches(aliasPath, targetPath, "retarget");
		console.log(`Already linked ${aliasPath} -> ${targetPath}`);
		return;
	}

	if (options.whatIf) {
		console.log(`Would link ${aliasPath} -> ${targetPath}`);
		return;
	}

	mkdirSync(dirname(aliasPath), { recursive: true });
	const linkType = process.platform === "win32" ? "junction" : "dir";
	symlinkSync(targetPath, aliasPath, linkType);
	console.log(`Linked ${aliasPath} -> ${targetPath}`);
}

function main() {
	const options = parseArguments(process.argv.slice(2));
	if (options.help) {
		printHelp();
		return;
	}

	const initialPath = options.worktreePath
		? resolve(process.cwd(), options.worktreePath)
		: process.cwd();
	const initialRoot = getGitWorktreeRoot(initialPath);
	const sourceRoot = options.repoRoot
		? resolve(process.cwd(), options.repoRoot)
		: getGitSourceRoot(initialRoot);
	const manifestPath = resolveManifestPath(
		sourceRoot,
		options.manifestPath,
		options.skipMissingManifest,
	);
	if (!manifestPath) {
		console.log(`No worktree-link manifest found under ${sourceRoot}; skipping.`);
		return;
	}
	const links = readLinkManifest(manifestPath);
	const worktreeRoots = getWorktreeRoots(sourceRoot, options.worktreePath, options);

	if (worktreeRoots.length === 0) {
		console.log("No worktrees selected.");
		return;
	}

	for (const worktreeRoot of worktreeRoots) {
		console.log(`Processing worktree ${worktreeRoot} using ${manifestPath}`);
		for (const link of links) {
			setWorktreeLink(worktreeRoot, sourceRoot, link, options);
		}
	}
}

try {
	main();
} catch (error) {
	console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
	process.exitCode = 1;
}
