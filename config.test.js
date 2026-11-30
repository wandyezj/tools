// @ts-check

import { deepEqual, equal, match } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { report, test } from "./lib/test.js";

const sourceDirectory = path.dirname(fileURLToPath(import.meta.url));

/** @param {(directory: string) => void} callback */
function withConfigs(callback) {
    const directory = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), "tools-config-test-")));
    try {
        fs.copyFileSync(path.join(sourceDirectory, "config.js"), path.join(directory, "config.js"));
        fs.mkdirSync(path.join(directory, "lib"));
        for (const name of ["getConfig", "readFileJsonc", "parseJsonc", "expandPercentEnvVariables", "ensureDirectoryExists", "isPlainObject", "getOneOfOrUndefined", "printTable"]) {
            fs.copyFileSync(path.join(sourceDirectory, "lib", `${name}.js`), path.join(directory, "lib", `${name}.js`));
        }
        fs.writeFileSync(path.join(directory, "config.config.json"), '{"configs":["tools"]}');
        fs.writeFileSync(path.join(directory, "create-branch.config.json"), '{ // Versioned config\n"version":0}');
        fs.writeFileSync(path.join(directory, "git-repository-manager.config.json"), "{}");
        callback(directory);
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
}

/**
 * @param {string} directory
 * @param {string[]} args
 */
function runConfig(directory, args) {
    return spawnSync(process.execPath, [path.join(directory, "config.js"), ...args], {
        cwd: directory,
        encoding: "utf8",
        env: { ...process.env, USERPROFILE: directory, OneDrive: directory, r: directory },
    });
}

test("locations displays versioned, unversioned, and missing configs in TSV and aligned output", () => {
    withConfigs((directory) => {
        const tsv = runConfig(directory, ["--locations", "--tsv"]);
        equal(tsv.status, 0, tsv.stderr);
        equal(tsv.stdout.includes("\n\n"), false);
        const rows = tsv.stdout.trimEnd().split("\n").map((row) => row.split("\t"));
        deepEqual(rows[0], ["id", "path", "enable", "create-branch", "git-repository-manager", "scheduled-task"]);
        deepEqual(rows[1], ["tools", directory, ".", ". 0 +", ". ? -", ""]);
        const aligned = runConfig(directory, ["--locations"]);
        equal(aligned.status, 0, aligned.stderr);
        const alignedTables = aligned.stdout.trim().split("\n\n");
        equal(alignedTables.length, 2);
        deepEqual(alignedTables[0].split("\n").map((row) => row.trim().split(/ {2,}/)), [
            ["command", "minimum config version"],
            ["create-branch", "0"],
            ["git-repository-manager", "0"],
            ["scheduled-task", "0"],
        ]);
        match(alignedTables[1].split("\n")[1], /\.  +\. 0 \+  +\. \? -  *$/);
    });
});

test("list displays version markers only for existing configs", () => {
    withConfigs((directory) => {
        const result = runConfig(directory, ["--list"]);
        equal(result.status, 0, result.stderr);
        const lines = result.stdout.split("\n");
        equal(lines.includes(`. 0 +  ${path.join(directory, "create-branch.config.json")}`), true);
        equal(lines.includes(`. ? -  ${path.join(directory, "git-repository-manager.config.json")}`), true);
        equal(lines.includes(`  ${path.join(directory, "scheduled-task.config.json")}`), true);
    });
});

test("locations preserves version zero and reports malformed configs", () => {
    withConfigs((directory) => {
        fs.writeFileSync(path.join(directory, "create-branch.config.json"), '{"version":0}');
        const result = runConfig(directory, ["--locations", "--tsv"]);
        equal(result.status, 0, result.stderr);
        equal(result.stdout.split("\n")[1].split("\t")[3], ". 0 +");
        fs.writeFileSync(path.join(directory, "create-branch.config.json"), "{invalid}");
        const invalid = runConfig(directory, ["--locations"]);
        equal(invalid.status, 1);
        match(invalid.stderr, /SyntaxError/);
    });
});

test("locations shows the repository minimum and rejects unsupported policy versions", () => {
    withConfigs((directory) => {
        fs.writeFileSync(path.join(directory, "config.tools.json"), JSON.stringify({
            minimumVersions: { "create-branch": 0, "git-repository-manager": 0, "scheduled-task": 0 },
        }));
        const tsv = runConfig(directory, ["--locations", "--tsv"]);
        equal(tsv.status, 0, tsv.stderr);
        deepEqual(tsv.stdout.split("\n")[1].split("\t"), ["tools", directory, ".", ". 0 +", ". ? -", ""]);
        const aligned = runConfig(directory, ["--locations"]);
        equal(aligned.status, 0, aligned.stderr);
        deepEqual(aligned.stdout.trim().split("\n\n")[0].split("\n").map((row) => row.trim().split(/ {2,}/)), [
            ["command", "minimum config version"],
            ["create-branch", "0"],
            ["git-repository-manager", "0"],
            ["scheduled-task", "0"],
        ]);
        fs.writeFileSync(path.join(directory, "config.tools.json"), '{"minimumVersions":{"create-branch":1}}');
        const invalid = runConfig(directory, ["--locations"]);
        equal(invalid.status, 1);
        match(invalid.stderr, /create-branch must have one of the following versions: 0/);
    });
});

test("locations displays unsupported config versions as unknown without coercion", () => {
    withConfigs((directory) => {
        for (const version of [1, "0", null]) {
            fs.writeFileSync(path.join(directory, "create-branch.config.json"), JSON.stringify({ version }));
            const result = runConfig(directory, ["--locations", "--tsv"]);
            equal(result.status, 0, result.stderr);
            equal(result.stdout.split("\n")[1].split("\t")[3], ". ? -");
            equal(result.stderr, "");
        }
    });
});

report();
