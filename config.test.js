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
        deepEqual(rows[0], ["id", "path", "enable", "alias", "create-branch", "git-repository-manager", "scheduled-task"]);
        deepEqual(rows[1], ["tools", directory, ".", "", ". 0 +", ". ? -", ""]);
        const aligned = runConfig(directory, ["--locations"]);
        equal(aligned.status, 0, aligned.stderr);
        const alignedTables = aligned.stdout.trim().split("\n\n");
        equal(alignedTables.length, 2);
        deepEqual(alignedTables[0].split("\n").map((row) => row.trim().split(/ {2,}/)), [
            ["command", "minimum config version"],
            ["alias", "0"],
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
        equal(lines.includes(`  ${path.join(directory, "alias.config.json")}`), true);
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
        equal(result.stdout.split("\n")[1].split("\t")[4], ". 0 +");
        fs.writeFileSync(path.join(directory, "create-branch.config.json"), "{invalid}");
        const invalid = runConfig(directory, ["--locations"]);
        equal(invalid.status, 1);
        match(invalid.stderr, /SyntaxError/);
    });
});

test("locations shows the repository minimum and rejects unsupported policy versions", () => {
    withConfigs((directory) => {
        fs.writeFileSync(path.join(directory, "config.tools.json"), JSON.stringify({
            minimumVersions: { "alias": 0, "create-branch": 0, "git-repository-manager": 0, "scheduled-task": 0 },
        }));
        const tsv = runConfig(directory, ["--locations", "--tsv"]);
        equal(tsv.status, 0, tsv.stderr);
        deepEqual(tsv.stdout.split("\n")[1].split("\t"), ["tools", directory, ".", "", ". 0 +", ". ? -", ""]);
        const aligned = runConfig(directory, ["--locations"]);
        equal(aligned.status, 0, aligned.stderr);
        deepEqual(aligned.stdout.trim().split("\n\n")[0].split("\n").map((row) => row.trim().split(/ {2,}/)), [
            ["command", "minimum config version"],
            ["alias", "0"],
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
            equal(result.stdout.split("\n")[1].split("\t")[4], ". ? -");
            equal(result.stderr, "");
        }
    });
});

test("setup creates only the search config without requiring r and preserves existing content", () => {
    withConfigs((directory) => {
        const configPath = path.join(directory, "config.config.json");
        const templatePath = path.join(directory, "config.config.template.json");
        fs.copyFileSync(path.join(sourceDirectory, "config.config.template.json"), templatePath);
        fs.unlinkSync(configPath);
        const before = fs.readdirSync(directory).sort();
        const result = spawnSync(process.execPath, [path.join(directory, "config.js"), "--setup"], {
            cwd: directory,
            encoding: "utf8",
            env: { ...process.env, r: "" },
        });
        equal(result.status, 0, result.stderr);
        equal(result.stderr, "");
        equal(fs.readFileSync(configPath, "utf8"), fs.readFileSync(templatePath, "utf8"));
        deepEqual(fs.readdirSync(directory).sort(), [...before, "config.config.json"].sort());

        fs.writeFileSync(configPath, "existing custom config");
        fs.unlinkSync(templatePath);
        const repeated = runConfig(directory, ["--setup"]);
        equal(repeated.status, 0, repeated.stderr);
        equal(fs.readFileSync(configPath, "utf8"), "existing custom config");
        equal(fs.existsSync(path.join(directory, ".config")), false);
    });
});

test("setup rejects conflicting commands and copy-only options before creating files", () => {
    withConfigs((directory) => {
        const configPath = path.join(directory, "config.config.json");
        fs.unlinkSync(configPath);
        for (const args of [
            ["--setup", "--copy"],
            ["--setup", "--list"],
            ["--setup", "--tsv"],
            ["--setup", "--override=alias"],
        ]) {
            const result = runConfig(directory, args);
            equal(result.status, 1);
            equal(result.stderr.length > 0, true);
            equal(fs.existsSync(configPath), false);
            equal(fs.existsSync(path.join(directory, ".config")), false);
        }
    });
});

test("copy preserves existing configs unless their template names are overridden", () => {
    withConfigs((directory) => {
        const names = ["alias", "create-branch", "git-repository-manager", "scheduled-task"];
        for (const name of names) {
            fs.copyFileSync(
                path.join(sourceDirectory, `${name}.config.template.json`),
                path.join(directory, `${name}.config.template.json`)
            );
        }
        fs.copyFileSync(
            path.join(sourceDirectory, "config.config.template.json"),
            path.join(directory, "config.config.template.json")
        );
        const destination = path.join(directory, ".config");
        fs.mkdirSync(destination);
        for (const name of names.slice(0, 3)) {
            fs.writeFileSync(path.join(destination, `tools.${name}.config.json`), "existing");
        }
        const searchConfig = fs.readFileSync(path.join(directory, "config.config.json"), "utf8");
        const initial = runConfig(directory, ["--copy"]);
        equal(initial.status, 0, initial.stderr);
        for (const name of names.slice(0, 3)) {
            equal(fs.readFileSync(path.join(destination, `tools.${name}.config.json`), "utf8"), "existing");
        }
        fs.unlinkSync(path.join(destination, "tools.scheduled-task.config.json"));
        const result = runConfig(directory, ["--copy", "--override=  alias   create-branch  "]);
        equal(result.status, 0, result.stderr);
        for (const name of ["alias", "create-branch", "scheduled-task"]) {
            equal(
                fs.readFileSync(path.join(destination, `tools.${name}.config.json`), "utf8"),
                fs.readFileSync(path.join(directory, `${name}.config.template.json`), "utf8")
            );
        }
        equal(fs.readFileSync(path.join(destination, "tools.git-repository-manager.config.json"), "utf8"), "existing");
        equal(fs.readFileSync(path.join(directory, "config.config.json"), "utf8"), searchConfig);
    });
});

test("override requires copy and valid nonempty template names before any files are copied", () => {
    withConfigs((directory) => {
        const withoutCopy = runConfig(directory, ["--list", "--override=alias"]);
        equal(withoutCopy.status, 1);
        match(withoutCopy.stderr, /--override requires --copy/);
        for (const override of ["", "  ", "unknown", "alias unknown", "../alias"]) {
            const result = runConfig(directory, ["--copy", `--override=${override}`]);
            equal(result.status, 1);
            match(result.stderr, /--override requires space-separated template names/);
            equal(fs.existsSync(path.join(directory, ".config")), false);
        }
    });
});

test("enable uncomments only the requested location and preserves formatting", () => {
    withConfigs((directory) => {
        const configPath = path.join(directory, "config.config.json");
        const original = `{
    "version": 0,
    "configs": [
        "tools",
        // "userprofile-desktop", // Keep this note.
        // "userprofile-desktop-tools",
        "r-dot-config"
    ]
}
`.replace(/\n/g, "\r\n");
        fs.writeFileSync(configPath, original);
        const result = runConfig(directory, ["--enable=userprofile-desktop"]);
        equal(result.status, 0, result.stderr);
        const expected = original.replace('// "userprofile-desktop",', '"userprofile-desktop",');
        equal(fs.readFileSync(configPath, "utf8"), expected);
        const locations = runConfig(directory, ["--locations", "--tsv"]);
        equal(locations.status, 0, locations.stderr);
        const row = locations.stdout.split("\n").find((line) => line.startsWith("userprofile-desktop\t"));
        equal(row?.split("\t")[2], ".");
        const repeated = runConfig(directory, ["--enable=userprofile-desktop"]);
        equal(repeated.status, 0, repeated.stderr);
        match(repeated.stdout, /Already enabled/);
        equal(fs.readFileSync(configPath, "utf8"), expected);
    });
});

test("enable rejects invalid requests without modifying the config", () => {
    withConfigs((directory) => {
        const configPath = path.join(directory, "config.config.json");
        const original = fs.readFileSync(configPath, "utf8");
        for (const args of [
            ["--enable="],
            ["--enable=unknown"],
            ["--enable=tools", "--list"],
            ["--enable=tools", "--tsv"],
            ["--enable=tools", "--override=alias"],
        ]) {
            const result = runConfig(directory, args);
            equal(result.status, 1);
            equal(result.stderr.length > 0, true);
            equal(fs.readFileSync(configPath, "utf8"), original);
        }

        for (const text of [
            '{"configs":["tools"]}\n// "userprofile-desktop"',
            '{\n"configs": [\n// "userprofile-desktop",\n"tools"\ninvalid\n]}',
            '{\n"configs": [\n"tools"\n// "userprofile-desktop"\n]}',
        ]) {
            fs.writeFileSync(configPath, text);
            const result = runConfig(directory, ["--enable=userprofile-desktop"]);
            equal(result.status, 1);
            equal(fs.readFileSync(configPath, "utf8"), text);
        }
        fs.unlinkSync(configPath);
        const missing = runConfig(directory, ["--enable=userprofile-desktop"]);
        equal(missing.status, 1);
        match(missing.stderr, /ENOENT/);
        equal(fs.existsSync(configPath), false);
    });
});

test("disable comments out only the requested location and preserves formatting", () => {
    withConfigs((directory) => {
        const configPath = path.join(directory, "config.config.json");
        const original = `{
    "version": 0,
    "configs": [
        "tools",
        "userprofile-desktop", // Keep this note.
        // "userprofile-desktop-tools",
        "r-dot-config"
    ]
}
`.replace(/\n/g, "\r\n");
        fs.writeFileSync(configPath, original);
        const result = runConfig(directory, ["--disable=userprofile-desktop"]);
        equal(result.status, 0, result.stderr);
        const expected = original.replace('"userprofile-desktop",', '// "userprofile-desktop",');
        equal(fs.readFileSync(configPath, "utf8"), expected);
        const locations = runConfig(directory, ["--locations", "--tsv"]);
        equal(locations.status, 0, locations.stderr);
        const row = locations.stdout.split("\n").find((line) => line.startsWith("userprofile-desktop\t"));
        equal(row?.split("\t")[2], "");
        const repeated = runConfig(directory, ["--disable=userprofile-desktop"]);
        equal(repeated.status, 0, repeated.stderr);
        match(repeated.stdout, /Already disabled/);
        equal(fs.readFileSync(configPath, "utf8"), expected);
        const reenabled = runConfig(directory, ["--enable=userprofile-desktop"]);
        equal(reenabled.status, 0, reenabled.stderr);
        equal(fs.readFileSync(configPath, "utf8"), original);
    });
});

test("disable rejects invalid requests without modifying the config", () => {
    withConfigs((directory) => {
        const configPath = path.join(directory, "config.config.json");
        const original = fs.readFileSync(configPath, "utf8");
        for (const args of [
            ["--disable="],
            ["--disable=unknown"],
            ["--disable=tools", "--enable=tools"],
            ["--disable=tools", "--list"],
            ["--disable=tools", "--tsv"],
            ["--disable=tools", "--override=alias"],
        ]) {
            const result = runConfig(directory, args);
            equal(result.status, 1);
            equal(result.stderr.length > 0, true);
            equal(fs.readFileSync(configPath, "utf8"), original);
        }

        for (const text of [
            '{"configs":["tools"]}',
            '{\n    "configs": [\n        "tools",\n        "r-dot-config"\n    ]\n}',
        ]) {
            fs.writeFileSync(configPath, text);
            const id = text.includes("r-dot-config") ? "r-dot-config" : "tools";
            const result = runConfig(directory, [`--disable=${id}`]);
            equal(result.status, 1);
            equal(fs.readFileSync(configPath, "utf8"), text);
        }

        fs.unlinkSync(configPath);
        const missing = runConfig(directory, ["--disable=userprofile-desktop"]);
        equal(missing.status, 1);
        match(missing.stderr, /ENOENT/);
        equal(fs.existsSync(configPath), false);
    });
});

report();
