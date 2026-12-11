// @ts-check

import { deepEqual, equal, match } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { manual as helloManual } from "./hello.js";
import { manual } from "./manual.js";
import { report, test } from "./lib/test.js";

/**
 * @param {string} script
 * @param {string[]} args
 */
function run(script, args = []) {
    const scriptPath = path.isAbsolute(script) ? script : fileURLToPath(new URL(script, import.meta.url));
    return spawnSync(process.execPath, [scriptPath, ...args], {
        cwd: tmpdir(),
        encoding: "utf8",
    });
}

test("lists registered manuals from outside the tools directory without running hello", () => {
    const result = run("./manual.js", ["--list"]);
    equal(result.status, 0, result.stderr);
    equal(result.stderr, "");
    deepEqual(result.stdout.trimEnd().split(/\r?\n/), [
        `hello\t${helloManual.split("\n")[0]}`,
        `manual\t${manual.split("\n")[0]}`,
    ]);
});

test("prints the complete exported manual for hello and for itself", () => {
    for (const [name, expected] of [["hello", helloManual], ["manual", manual]]) {
        const result = run("./manual.js", [name]);
        equal(result.status, 0, result.stderr);
        equal(result.stderr, "");
        equal(result.stdout, `${expected}\n`);
    }
    for (const args of [[], ["--help"], ["-h"]]) {
        const result = run("./manual.js", args);
        equal(result.status, 0, result.stderr);
        equal(result.stdout, `${manual}\n`);
    }
});

test("rejects unknown, unregistered, and path-like names without executing them", () => {
    for (const name of ["missing", "command", "../hello", "hello.js"]) {
        const result = run("./manual.js", [name]);
        equal(result.status, 1);
        equal(result.stdout, "");
        match(result.stderr, /No manual registered/);
    }
});

test("rejects unknown options and extra or conflicting arguments", () => {
    for (const args of [
        ["--unknown"],
        ["hello", "manual"],
        ["--help", "hello"],
        ["--list", "hello"],
        ["--help", "--list"],
        ["-h", "--list"],
    ]) {
        const result = run("./manual.js", args);
        equal(result.status, 1);
        equal(result.stdout, "");
        match(result.stderr, /Unknown option|Use t manual/);
    }
});

test("importing documented scripts is silent even when command-line arguments are present", () => {
    const urls = ["./hello.js", "./manual.js"].map((script) => new URL(script, import.meta.url).href);
    const result = spawnSync(process.execPath, [
        "--input-type=module",
        "--eval",
        `await import(${JSON.stringify(urls[0])}); await import(${JSON.stringify(urls[1])});`,
        "--",
        "--unknown",
    ], { encoding: "utf8" });
    equal(result.status, 0, result.stderr);
    equal(result.stdout, "");
    equal(result.stderr, "");
});

test("hello retains its greeting and echoes arguments verbatim", () => {
    const empty = run("./hello.js");
    equal(empty.status, 0, empty.stderr);
    equal(empty.stdout, "hello\nparameters:\n[]\n");
    const result = run("./hello.js", ["world", "--example=value", "-abc", "--", "two words"]);
    equal(result.status, 0, result.stderr);
    equal(result.stderr, "");
    equal(result.stdout, `hello
parameters:
[ 'world', '--example=value', '-abc', '--', 'two words' ]
`);
});

test("loads only requested scripts dynamically and reports missing or invalid exports", () => {
    const directory = fs.mkdtempSync(path.join(tmpdir(), "tools-manual-test-"));
    const script = path.join(directory, "manual.js");
    try {
        fs.copyFileSync(fileURLToPath(new URL("./manual.js", import.meta.url)), script);
        for (const args of [[], ["--help"], ["manual"]]) {
            const result = run(script, args);
            equal(result.status, 0, result.stderr);
            equal(result.stdout, `${manual}\n`);
        }
        const missing = run(script, ["hello"]);
        equal(missing.status, 1);
        match(missing.stderr, /Cannot find module/);

        for (const source of ["export const manual = 42;", "export const other = 'not a manual';"]) {
            fs.writeFileSync(path.join(directory, "hello.js"), source);
            const invalid = run(script, ["hello"]);
            equal(invalid.status, 1);
            equal(invalid.stdout, "");
            match(invalid.stderr, /Script "hello" must export a manual string/);
        }

        fs.writeFileSync(path.join(directory, "hello.js"), "export const manual = 'Dynamically loaded manual';");
        const result = run(script, ["hello"]);
        equal(result.status, 0, result.stderr);
        equal(result.stdout, "Dynamically loaded manual\n");
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

report();
