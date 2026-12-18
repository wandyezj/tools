// @ts-check

import { equal, match } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { report, test } from "./lib/test.js";

const sourceDirectory = path.dirname(fileURLToPath(import.meta.url));

/** @param {(directory: string) => void} callback */
function withLauncher(callback) {
    const directory = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), "tools-alias-test-")));
    try {
        for (const name of ["t", "alias.js", "config.js"]) {
            fs.copyFileSync(path.join(sourceDirectory, name), path.join(directory, name));
        }
        fs.mkdirSync(path.join(directory, "lib"));
        for (const name of ["getConfig", "platform", "expandPercentEnvVariables", "getOneOfOrUndefined",
            "isPlainObject", "readFileJsonc", "parseJsonc", "ensureDirectoryExists", "printTable"]) {
            fs.copyFileSync(path.join(sourceDirectory, "lib", `${name}.js`), path.join(directory, "lib", `${name}.js`));
        }
        fs.writeFileSync(path.join(directory, "config.config.json"), '{"configs":["tools"]}');
        fs.writeFileSync(path.join(directory, "alias.config.json"), JSON.stringify({
            version: 0,
            alias: {
                "inline-failure": { inline: true, mac: "exit 9", linux: "exit 9", windows: "exit 9" },
            },
        }));
        fs.writeFileSync(path.join(directory, "probe.js"),
            'console.log("child output"); console.error("child error"); process.exit(Number(process.argv[2]));');
        callback(directory);
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
}

/**
 * @param {string} directory
 * @param {string[]} args
 */
function runLauncher(directory, args) {
    return spawnSync(process.execPath, [path.join(directory, "t"), ...args], {
        cwd: directory,
        encoding: "utf8",
    });
}

test("launcher preserves child output and success or failure exit codes without a wrapper error", () => {
    withLauncher((directory) => {
        for (const status of [0, 1, 7]) {
            const result = runLauncher(directory, ["probe", `${status}`]);
            equal(result.status, status, result.stderr);
            equal(result.stdout.trim(), "child output");
            equal(result.stderr.trim(), "child error");
        }
    });
});

test("config validation prints only its message through the launcher", () => {
    withLauncher((directory) => {
        const result = runLauncher(directory, ["config"]);
        equal(result.status, 1);
        equal(result.stdout, "");
        equal(result.stderr.trim(),
            "Choose only one command: --help, --locations, --list, --enable, --disable, --setup, or --copy.");
    });
});

if (process.platform !== "win32") {
    test("inline shell aliases propagate their exit code without a wrapper error", () => {
        withLauncher((directory) => {
            const result = runLauncher(directory, ["inline-failure"]);
            equal(result.status, 9, result.stderr);
            equal(result.stdout, "");
            equal(result.stderr, "");
        });
    });
}

test("emit prints the command without executing it or propagating its failure", () => {
    withLauncher((directory) => {
        const result = spawnSync(process.execPath, [
            path.join(directory, "alias.js"), "--emit", "probe", "7",
        ], { cwd: directory, encoding: "utf8" });
        equal(result.status, 0, result.stderr);
        equal(result.stderr, "");
        match(result.stdout, /probe\.js 7$/);
        equal(result.stdout.includes("child output"), false);
    });
});

report();
