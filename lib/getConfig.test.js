// @ts-check

import { deepEqual, equal, throws } from "node:assert/strict";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { getConfig, getConfigFilePaths, getConfigSearch, getConfigs, getToolsConfig, isValidConfigName, readConfig, readConfigEntry, readConfigVersion } from "./getConfig.js";
import { report, test } from "./test.js";

/**
 * Run a callback with temporary environment variable overrides and restore originals afterward.
 *
 * @param {Record<string, string | undefined>} overrides
 * @param {() => void} callback
 */
function withEnv(overrides, callback) {
    /** @type {Record<string, string | undefined>} */
    const previous = {};
    for (const key of Object.keys(overrides)) {
        previous[key] = process.env[key];
        const value = overrides[key];
        if (value === undefined) {
            delete process.env[key];
        } else {
            process.env[key] = value;
        }
    }

    try {
        callback();
    } finally {
        for (const key of Object.keys(overrides)) {
            const value = previous[key];
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        }
    }
}

/**
 * Run a callback with a temporary directory that is removed afterward.
 *
 * @param {(tempDir: string) => void} callback
 */
function withTempDir(callback) {
    const tempDir = fs.mkdtempSync(path.join(tmpdir(), "tools-get-config-test-"));
    try {
        callback(tempDir);
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
}

/**
 * Write a JSON object to disk, creating parent directories if needed.
 *
 * @param {string} filePath
 * @param {unknown} data
 */
function writeJson(filePath, data) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data), "utf8");
}

test("readConfigVersion preserves supported versions and returns undefined for missing or invalid values", () => {
    /** @type {unknown[][]} */
    const warnings = [];
    const originalWarn = console.warn;
    console.warn = (...args) => warnings.push(args);
    try {
        equal(readConfigVersion(undefined), undefined);
        equal(readConfigVersion(0), 0);
        equal(warnings.length, 0);
        const invalidVersions = [1, null, "0", "1", true, false, -1, 2, 1.5, NaN, Infinity, {}, []];
        for (const version of invalidVersions) {
            equal(readConfigVersion(version), undefined);
        }
        equal(warnings.length, 0);
    } finally {
        console.warn = originalWarn;
    }
});

test("readConfig preserves undefined or explicit versions and other settings", () => {
    withTempDir((tempDir) => {
        const filePath = path.join(tempDir, "sample.config.json");
        for (const version of [undefined, 0]) {
            writeJson(filePath, { version, prefix: "feature-" });
            deepEqual(readConfig(filePath), { version, prefix: "feature-" });
        }
        fs.writeFileSync(filePath, "{invalid}", "utf8");
        throws(() => readConfig(filePath), SyntaxError);
    });
});

test("getConfigs retains metadata but excludes undefined versions at the default minimum", () => {
    withTempDir((tempDir) => {
        writeJson(path.join(tempDir, "config.config.json"), { configs: ["tools"] });
        const filePath = path.join(tempDir, "sample.config.json");
        deepEqual(getConfigs(tempDir, "sample"), [
            { path: filePath, exists: false, config: undefined, valid: false },
        ]);
        writeJson(filePath, { prefix: "feature-" });
        deepEqual(getConfigs(tempDir, "sample"), [
            {
                path: filePath, exists: true, config: { prefix: "feature-", version: undefined },
                valid: false,
            },
        ]);
        deepEqual(getConfig(tempDir, "sample"), {});
    });
});

test("readConfigEntry defaults its minimum to zero without replacing undefined versions", () => {
    withTempDir((tempDir) => {
        const filePath = path.join(tempDir, "sample.config.json");
        deepEqual(readConfigEntry(filePath), { path: filePath, exists: false, config: undefined, valid: false });
        for (const version of [undefined, "0", "1", null, 1, 2]) {
            writeJson(filePath, { version });
            const entry = readConfigEntry(filePath);
            equal(entry.config?.version, undefined);
            equal(entry.valid, false);
            equal(readConfigEntry(filePath, 0).valid, false);
        }
        writeJson(filePath, { version: 0 });
        equal(readConfigEntry(filePath).config?.version, 0);
        equal(readConfigEntry(filePath, 0).valid, true);
    });
});

test("repository policy defaults to zero when absent and rejects invalid policy values", () => {
    withTempDir((tempDir) => {
        deepEqual(getToolsConfig(tempDir), { minimumVersions: {} });
        const policyPath = path.join(tempDir, "config.tools.json");
        writeJson(policyPath, { minimumVersions: { sample: 0, legacy: 0 } });
        deepEqual(getToolsConfig(tempDir), { minimumVersions: { sample: 0, legacy: 0 } });
        for (const policy of [
            null,
            { version: 1 },
            { version: 1, minimumVersions: [] },
            ...[-1, 1, 1.5, 2, 3, "1", null, true].map((version) => ({ minimumVersions: { sample: version } })),
            { version: 1, minimumVersions: { "invalid_name": 1 } },
        ]) {
            writeJson(policyPath, policy);
            throws(() => getToolsConfig(tempDir), /Invalid config policy/);
        }
        fs.writeFileSync(policyPath, "{invalid}");
        throws(() => getToolsConfig(tempDir), SyntaxError);
    });
});

test("getConfig merges existing configs in precedence order and omits missing configs from reducers", () => {
    withTempDir((tempDir) => {
        const rDir = path.join(tempDir, "r");
        writeJson(path.join(tempDir, "config.config.json"), { configs: ["tools", "r-config", "r-dot-config"] });
        writeJson(path.join(tempDir, "config.tools.json"), { minimumVersions: { sample: 0 } });
        writeJson(path.join(tempDir, "sample.config.json"), { version: 0, base: true, value: "base" });
        writeJson(path.join(rDir, ".config", "tools.sample.config.json"), { version: 0, value: "last" });
        withEnv({ USERPROFILE: undefined, OneDrive: undefined, r: rDir }, () => {
            const entries = getConfigs(tempDir, "sample");
            deepEqual(entries.map(({ config, valid }) => [config?.version, valid]),
                [[0, true], [undefined, false], [0, true]]);
            equal(entries[1].config, undefined);
            deepEqual(getConfig(tempDir, "sample"), { version: 0, base: true, value: "last" });
            /** @type {number[]} */
            const versions = [];
            getConfig(tempDir, "sample", {
                reduceConfig: (previous, current) => {
                    versions.push(current.version);
                    return { ...previous, ...current };
                },
            });
            deepEqual(versions, [0, 0]);
        });
    });
});

test("isValidConfigName accepts lowercase-leading names with letters, digits, and hyphens", () => {
    equal(isValidConfigName("a"), true);
    equal(isValidConfigName("alias"), true);
    equal(isValidConfigName("scheduledtask"), true);
    equal(isValidConfigName("config123"), true);
    equal(isValidConfigName("abc123"), true);
    equal(isValidConfigName("scheduled-task"), true);
    equal(isValidConfigName("git-repository-manager"), true);
    equal(isValidConfigName("config-123"), true);
    equal(isValidConfigName("config-"), true);
});

test("isValidConfigName rejects invalid first characters, uppercase letters, consecutive hyphens, and unsupported characters", () => {
    equal(isValidConfigName(""), false);
    equal(isValidConfigName("A"), false);
    equal(isValidConfigName("Alias"), false);
    equal(isValidConfigName("scheduledTask"), false);
    equal(isValidConfigName("aBC123"), false);
    equal(isValidConfigName("scheduled-Task"), false);
    equal(isValidConfigName("config--name"), false);
    equal(isValidConfigName("config--"), false);
    equal(isValidConfigName("config---name"), false);
    equal(isValidConfigName("1Config"), false);
    equal(isValidConfigName("-config"), false);
    equal(isValidConfigName("scheduled_Task"), false);
    equal(isValidConfigName("config.json"), false);
    equal(isValidConfigName("../config"), false);
    equal(isValidConfigName("config Name"), false);
});

test("getConfigFilePaths throws on invalid config names", () => {
    throws(() => getConfigFilePaths("/base", ""), /Invalid configuration name/);
    throws(() => getConfigFilePaths("/base", "Alias"), /Invalid configuration name/);
    throws(() => getConfigFilePaths("/base", "scheduledTask"), /Invalid configuration name/);
    throws(() => getConfigFilePaths("/base", "config--name"), /Invalid configuration name/);
    throws(() => getConfigFilePaths("/base", "invalid_name"), /Invalid configuration name/);
    throws(() => getConfigFilePaths("/base", "-config"), /Invalid configuration name/);
    throws(() => getConfigFilePaths("/base", "../Traversal"), /Invalid configuration name/);
});

test("getConfigFilePaths preserves hyphens in configuration filenames", () => {
    withTempDir((tempDir) => {
        writeJson(path.join(tempDir, "config.config.json"), { configs: ["tools"] });
        equal(
            getConfigFilePaths(tempDir, "git-repository-manager")[0],
            path.join(tempDir, "git-repository-manager.config.json")
        );
    });
});

test("getConfigSearch preserves environment placeholders when env vars are unset", () => {
    withEnv({ USERPROFILE: undefined, OneDrive: undefined, r: undefined }, () => {
        const baseDir = path.join("/workspace", "app");
        const result = getConfigSearch(baseDir, "sample").map(({ fullPathExpanded }) => fullPathExpanded);

        deepEqual(result, [
            path.join(baseDir, "sample.config.json"),
            path.join("%USERPROFILE%", "Desktop", "tools.sample.config.json"),
            path.join("%USERPROFILE%", "Desktop", "tools", "tools.sample.config.json"),
            path.join("%USERPROFILE%", "Documents", "tools.sample.config.json"),
            path.join("%USERPROFILE%", "Documents", "tools", "tools.sample.config.json"),
            path.join("%OneDrive%", "Desktop", "tools.sample.config.json"),
            path.join("%OneDrive%", "Desktop", "tools", "tools.sample.config.json"),
            path.join("%OneDrive%", "Documents", "tools.sample.config.json"),
            path.join("%OneDrive%", "Documents", "tools", "tools.sample.config.json"),
            path.join("%r%", "config", "tools.sample.config.json"),
            path.join("%r%", ".config", "tools.sample.config.json"),
        ]);
    });
});

test("getConfigFilePaths includes USERPROFILE, OneDrive, and r locations in order", () => {
    withTempDir((baseDir) => {
        writeJson(path.join(baseDir, "config.config.json"), {
            configs: getConfigSearch(baseDir, "sample").map(({ id }) => id),
        });
        const userProfile = path.join("/users", "alice");
        const oneDrive = path.join("/users", "alice", "OneDrive");
        const rDir = path.join("/repos", "root");

        withEnv({ USERPROFILE: userProfile, OneDrive: oneDrive, r: rDir }, () => {
            const result = getConfigFilePaths(baseDir, "sample");

            deepEqual(result, [
                path.join(baseDir, "sample.config.json"),
                path.join(userProfile, "Desktop", "tools.sample.config.json"),
                path.join(userProfile, "Desktop", "tools", "tools.sample.config.json"),
                path.join(userProfile, "Documents", "tools.sample.config.json"),
                path.join(userProfile, "Documents", "tools", "tools.sample.config.json"),
                path.join(oneDrive, "Desktop", "tools.sample.config.json"),
                path.join(oneDrive, "Desktop", "tools", "tools.sample.config.json"),
                path.join(oneDrive, "Documents", "tools.sample.config.json"),
                path.join(oneDrive, "Documents", "tools", "tools.sample.config.json"),
                path.join(rDir, "config", "tools.sample.config.json"),
                path.join(rDir, ".config", "tools.sample.config.json"),
            ]);
        });
    });
});

test("getConfigFilePaths filters configured IDs without changing precedence", () => {
    withTempDir((tempDir) => {
        const rDir = path.join(tempDir, "r");
        writeJson(path.join(tempDir, "config.config.json"), {
            configs: ["r-dot-config", "tools", "r-config", "unknown"],
        });

        withEnv({ USERPROFILE: undefined, OneDrive: undefined, r: rDir }, () => {
            deepEqual(getConfigFilePaths(tempDir, "sample"), [
                path.join(tempDir, "sample.config.json"),
                path.join(rDir, "config", "tools.sample.config.json"),
                path.join(rDir, ".config", "tools.sample.config.json"),
            ]);
        });
    });
});

test("getConfigFilePaths disables all locations when configs is absent or null", () => {
    withTempDir((tempDir) => {
        deepEqual(getConfigFilePaths(tempDir, "sample"), []);
        for (const config of [{}, { configs: null }]) {
            writeJson(path.join(tempDir, "config.config.json"), config);
            deepEqual(getConfigFilePaths(tempDir, "sample"), []);
        }
    });
});

test("getConfigFilePaths allows an empty configs array to disable all locations", () => {
    withTempDir((tempDir) => {
        writeJson(path.join(tempDir, "config.config.json"), { configs: [] });
        deepEqual(getConfigFilePaths(tempDir, "sample"), []);
        deepEqual(getConfig(tempDir, "sample"), {});
    });
});

test("getConfigFilePaths rejects invalid configs values", () => {
    withTempDir((tempDir) => {
        for (const configs of ["tools", 1, {}, ["tools", 123]]) {
            writeJson(path.join(tempDir, "config.config.json"), { configs });
            throws(() => getConfigFilePaths(tempDir, "sample"), /configs must be an array of strings/);
        }
    });
});

test("getConfig only loads files from enabled search locations", () => {
    withTempDir((tempDir) => {
        const rDir = path.join(tempDir, "r");
        writeJson(path.join(tempDir, "config.config.json"), { configs: ["r-dot-config"] });
        writeJson(path.join(tempDir, "sample.config.json"), { version: 0, excluded: true });
        writeJson(path.join(rDir, ".config", "tools.sample.config.json"), { version: 0, included: true });

        withEnv({ USERPROFILE: undefined, OneDrive: undefined, r: rDir }, () => {
            deepEqual(getConfig(tempDir, "sample"), { included: true, version: 0 });
        });
    });
});

test("getConfig returns an empty object when no configuration files exist", () => {
    withTempDir((tempDir) => {
        withEnv({ USERPROFILE: undefined, OneDrive: undefined, r: undefined }, () => {
            const config = getConfig(tempDir, "missing");
            deepEqual(config, {});
        });
    });
});

test("getConfig merges files in precedence order using default shallow merge", () => {
    withTempDir((tempDir) => {
        const baseDir = path.join(tempDir, "base");
        const userProfile = path.join(tempDir, "user");
        const rDir = path.join(tempDir, "r");

        writeJson(path.join(baseDir, "config.config.json"), {
            configs: ["tools", "userprofile-documents-tools", "r-config", "r-dot-config"],
        });
        writeJson(path.join(baseDir, "app.json"), {
            fromBaseJson: true,
            overriddenByBaseConfig: "baseJson",
            overriddenByUser: "baseJson",
            overriddenByR: "baseJson",
        });
        writeJson(path.join(baseDir, "app.config.json"), {
            version: 0,
            fromBaseConfig: true,
            overriddenByBaseConfig: "baseConfig",
            overriddenByUser: "baseConfig",
            overriddenByR: "baseConfig",
        });
        writeJson(path.join(userProfile, "Documents", "tools", "tools.app.config.json"), {
            version: 0,
            fromUserTools: true,
            overriddenByUser: "userTools",
            overriddenByR: "userTools",
        });
        writeJson(path.join(rDir, "config", "tools.app.config.json"), {
            version: 0,
            overriddenByR: "rConfig",
        });
        writeJson(path.join(rDir, ".config", "tools.app.config.json"), {
            version: 0,
            overriddenByR: "rDotConfig",
        });

        withEnv({ USERPROFILE: userProfile, OneDrive: undefined, r: rDir }, () => {
            const config = getConfig(baseDir, "app");

            deepEqual(config, {
                version: 0,
                fromBaseConfig: true,
                fromUserTools: true,
                overriddenByBaseConfig: "baseConfig",
                overriddenByUser: "userTools",
                overriddenByR: "rDotConfig",
            });
        });
    });
});

test("getConfig uses custom reduceConfig to combine array properties", () => {
    withTempDir((tempDir) => {
        const baseDir = path.join(tempDir, "base");
        const rDir = path.join(tempDir, "r");

        writeJson(path.join(baseDir, "config.config.json"), { configs: ["tools", "r-dot-config"] });
        writeJson(path.join(baseDir, "tasks.config.json"), {
            version: 0,
            items: ["one", "two"],
        });
        writeJson(path.join(rDir, ".config", "tools.tasks.config.json"), {
            version: 0,
            items: ["three"],
        });

        withEnv({ USERPROFILE: undefined, OneDrive: undefined, r: rDir }, () => {
            /** @type {{ items: string[] }} */
            const config = getConfig(baseDir, "tasks", {
                reduceConfig: (previous, current) => ({
                    ...previous,
                    ...current,
                    items: [...(previous.items || []), ...(current.items || [])],
                }),
            });

            deepEqual(config, { items: ["one", "two", "three"], version: 0 });
        });
    });
});

test("getConfig logs loaded and skipped file paths when printLoaded is true", () => {
    withTempDir((tempDir) => {
        const existingPath = path.join(tempDir, "print-test.config.json");
        const skippedPath = path.join(tempDir, ".config", "tools.print-test.config.json");
        writeJson(path.join(tempDir, "config.config.json"), { configs: ["tools", "r-config", "r-dot-config"] });
        writeJson(existingPath, { version: 0, enabled: true });
        writeJson(skippedPath, { enabled: false });

        /** @type {string[]} */
        const logs = [];
        /** @type {string[]} */
        let expectedLogs = [];
        const originalLog = console.log;
        console.log = (...args) => {
            logs.push(args.join(" "));
        };

        try {
            withEnv({ USERPROFILE: tempDir, OneDrive: tempDir, r: tempDir }, () => {
                expectedLogs = [
                    "Loading configs...",
                    ...getConfigFilePaths(tempDir, "print-test").map(
                        (filePath) => `${filePath === existingPath ? "." : filePath === skippedPath ? "!" : " "} ${filePath}`
                    ),
                ];
                const config = getConfig(tempDir, "print-test", { printLoaded: true });
                deepEqual(config, { enabled: true, version: 0 });
            });
        } finally {
            console.log = originalLog;
        }

        deepEqual(logs, expectedLogs);
    });
});

report();
