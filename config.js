// @ts-check

// Copy template configs and modify them
const path = require("node:path");
const fs = require("node:fs");
const { parseArgs } = require("node:util");
const { ensureDirectoryExists } = require("./lib/ensureDirectoryExists");
const { printTable } = require("./lib/printTable");
const { getConfigs, getConfigSearch, getConfigIds, getToolsConfig, readConfigEntry } = require("./lib/getConfig.js");
const { parseJsonc } = require("./lib/parseJsonc.js");

const templates = ["alias", "create-branch", "git-repository-manager", "scheduled-task"];

function commandHelp() {
    console.log(`Manage command configuration files and search locations.

Usage:
    t config -- [options]

Options:
    --help, -h       Show this help.
    --locations, -l  Show all search locations, enable status, and config existence.
        --tsv         Use tab-separated output with --locations (default: aligned spaces).
    --list           List enabled search paths for each command template.
    --enable=id      Uncomment a search location in config.config.json.
    --disable=id     Comment out a search location in config.config.json.
    --setup, -s      Create config.config.json from template.
    --copy           Copy missing command templates to %r%/.config.
                             Requires r to point to an existing directory; preserves existing files.
        --override   space separated template names to overwrite, even if they exist.
                     Names: ${templates.join(" ")}.

Markers:
    . in enable means the location is enabled.
    . x + means the config exists with version x and meets the repository minimum.
    . x - means the config exists but is below the minimum and will be skipped.
    * after a config marker means its search location is enabled, not necessarily that the config is valid or loaded.
    The minimum-version table shows the required version for each command.
    ? means the version is missing or invalid; it counts as 0 for minimum checks.
    Blank cells mean disabled or missing, respectively.

Examples:
    t config --locations
    t config --locations --tsv
    t config --list
    t config --enable="userprofile-desktop"
    t config --disable="userprofile-desktop"
    t config --setup
    t config --copy
    t config --copy --override="alias create-branch"

Choose one command: --help, --locations, --list, --enable, --disable, --setup, or --copy.
Use --tsv only with --locations.
Use --override only with --copy.`);
}

/**
 *
 * @param {{ exists: boolean, config: undefined | { version: number | undefined }, valid: boolean }} entry
 * @param {boolean | undefined} [enable] enable
 */
function configMarker({ exists, config, valid }, enable = undefined) {
    const validMark = valid ? "+" : "-";
    const versionMark = config && typeof config.version === "number" ? `${config.version}` : "?";
    const enableMark = enable === undefined ? " " : enable ? "*" : " ";
    return exists ? `. ${versionMark} ${validMark} ${enableMark}` : "";
}

function commandList() {
    for (const templateName of templates) {
        console.log(`\n\n${templateName}:\n`);
        for (const entry of getConfigs(__dirname, templateName)) {
            console.log(`${configMarker(entry)}  ${entry.path}`);
        }
    }
}

/** @param {boolean} tsv */
function commandLocations(tsv) {
    const configIds = getConfigIds(__dirname);
    const searches = templates.map((templateName) => getConfigSearch(__dirname, templateName));

    const { minimumVersions } = getToolsConfig(__dirname);
    const minimums = templates.map((name) => minimumVersions[name] ?? 0);

    if (!tsv) {
        console.log("");
        const minimumRows = [
            ["command", "minimum config version"],
            ...templates.map((name, column) => [name, `${minimums[column]}`]),
        ];
        printTable(minimumRows, tsv);
        console.log("");
    }

    const rows = [["id", "path", "enable", ...templates]];
    for (const { id, base, subdirectory } of searches[0]) {
        const directory = base ? `${base}/${subdirectory}` : subdirectory;
        const enabled = configIds === undefined || configIds.includes(id);
        const markers = searches.map((entries, column) => {
            const entry = entries.find((entry) => entry.id === id);
            if (!entry?.exists) {
                return "";
            }
            const config = readConfigEntry(entry.fullPathExpanded, minimums[column]);
            if (!config) {
                return "";
            }
            return configMarker(config, enabled);
        });
        rows.push([id, directory, enabled ? "." : "", ...markers]);
    }
    printTable(rows, tsv);
}

/**
 * @param {string} value
 * @returns {string | undefined}
 */
function parseJsonString(value) {
    try {
        return JSON.parse(value);
    } catch {
        return undefined;
    }
}

/** @param {string | undefined} id */
function commandEnable(id) {
    if (!id) {
        throw new Error("--enable requires a nonempty location id.");
    }

    const configPath = path.join(__dirname, "config.config.json");
    const text = fs.readFileSync(configPath, "utf8");
    if (getConfigIds(__dirname).includes(id)) {
        console.log(`Already enabled: ${id}`);
        return;
    }

    let found = false;
    const updated = text.replace(
        /^([ \t]*)\/\/[ \t]*("(?:[^"\\\r\n]|\\.)*")([ \t]*,?[ \t]*(?:\/\/[^\r\n]*)?\r?)$/gm,
        (line, indent, value, suffix) => {
            if (found || parseJsonString(value) !== id) {
                return line;
            }
            found = true;
            return `${indent}${value}${suffix}`;
        }
    );
    if (!found) {
        throw new Error(`No commented config location found for id: ${id}`);
    }

    /** @type {{ configs?: unknown }} */
    const config = parseJsonc(updated);
    if (!Array.isArray(config.configs) || !config.configs.includes(id)) {
        throw new Error(`Commented location is not in the configs array: ${id}`);
    }
    fs.writeFileSync(configPath, updated);
    console.log(`Enabled: ${id}`);
}

/** @param {string | undefined} id */
function commandDisable(id) {
    if (!id) {
        throw new Error("--disable requires a nonempty location id.");
    }

    const configPath = path.join(__dirname, "config.config.json");
    const text = fs.readFileSync(configPath, "utf8");
    if (!getConfigIds(__dirname).includes(id)) {
        const commentedPattern = /^([ \t]*)\/\/[ \t]*("(?:[^"\\\r\n]|\\.)*")([ \t]*,?[ \t]*(?:\/\/[^\r\n]*)?\r?)$/gm;
        const alreadyCommented = [...text.matchAll(commentedPattern)].some((match) => parseJsonString(match[2]) === id);
        if (alreadyCommented) {
            console.log(`Already disabled: ${id}`);
            return;
        }
        throw new Error(`No enabled config location found for id: ${id}`);
    }

    let found = false;
    const updated = text.replace(
        /^([ \t]*)("(?:[^"\\\r\n]|\\.)*")([ \t]*,?[ \t]*(?:\/\/[^\r\n]*)?\r?)$/gm,
        (line, indent, value, suffix) => {
            if (found || parseJsonString(value) !== id) {
                return line;
            }
            found = true;
            return `${indent}// ${value}${suffix}`;
        }
    );
    if (!found) {
        throw new Error(`No enabled config location found for id: ${id}`);
    }

    /** @type {{ configs?: unknown }} */
    const config = parseJsonc(updated);
    if (!Array.isArray(config.configs) || config.configs.includes(id)) {
        throw new Error(`Failed to disable config location in the configs array: ${id}`);
    }
    fs.writeFileSync(configPath, updated);
    console.log(`Disabled: ${id}`);
}

function commandSetup() {
    // Copy the search config template into tools without overwriting an existing config.
    const searchTemplatePath = path.join(__dirname, "config.config.template.json");
    const searchConfigPath = path.join(__dirname, "config.config.json");
    if (!fs.existsSync(searchConfigPath)) {
        console.log("Copy: config.config.template.json -> config.config.json");
        fs.copyFileSync(searchTemplatePath, searchConfigPath);
    }
}

/** @param {string[]} overrides */
function commandCopy(overrides) {
    const rDirectory = process.env["r"];
    if (!rDirectory) {
        throw new Error("Environment variable 'r' is not set");
    }

    const rExists = fs.existsSync(rDirectory);
    if (!rExists) {
        throw new Error(`Directory specified by environment variable 'r' does not exist: ${rDirectory}`);
    }

    const rConfigDirectory = path.join(rDirectory, ".config");
    ensureDirectoryExists(rConfigDirectory);

    commandSetup();

    // Copy template configs to the .config directory
    templates.forEach((templateName) => {
        const templateFileName = `${templateName}.config.template.json`;
        const configFileName = `tools.${templateName}.config.json`;

        const templateFilePath = path.join(__dirname, templateFileName);
        const destinationFilePath = path.join(rConfigDirectory, configFileName);

        if (overrides.includes(templateName) || !fs.existsSync(destinationFilePath)) {
            console.log(`Copy: ${templateFileName} -> %r%/.config/${configFileName}`);
            fs.copyFileSync(templateFilePath, destinationFilePath);
        }
    });
}

/** @enum {string} */
const Command = Object.freeze({
    Help: "Help",
    Locations: "Locations",
    List: "List",
    Enable: "Enable",
    Disable: "Disable",
    Setup: "Setup",
    Copy: "Copy",
});

function getArguments() {
    try {
        const { values } = parseArgs({
            options: {
                help: { type: "boolean", short: "h", default: false },
                locations: { type: "boolean", short: "l", default: false },
                tsv: { type: "boolean", default: false },
                list: { type: "boolean", default: false },
                enable: { type: "string" },
                disable: { type: "string" },
                setup: { type: "boolean", short: "s", default: false },
                copy: { type: "boolean", default: false },
                override: { type: "string" },
            },
        });
        return { values };
    } catch (error) {
        // Show a nicer error message for argument parsing errors, instead of the entire error stack.
        if (error instanceof Error) {
            console.error(`ERROR: ${error.message}`);
        } else {
            console.error(error);
        }
        process.exit(1);
    }
}

const { values } = getArguments();

/**
 * @typedef {object} CommandEntry
 * @property {boolean} value Whether the command's CLI option is selected.
 * @property {() => void} run Function that executes the command.
 */

/** @type {Record<(typeof Command)[keyof typeof Command], CommandEntry>} */
const commandMap = {
    [Command.Help]: { value: values.help, run: commandHelp },
    [Command.Locations]: { value: values.locations, run: () => commandLocations(values.tsv) },
    [Command.List]: { value: values.list, run: commandList },
    [Command.Enable]: { value: values.enable !== undefined, run: () => commandEnable(values.enable) },
    [Command.Disable]: { value: values.disable !== undefined, run: () => commandDisable(values.disable) },
    [Command.Setup]: { value: values.setup, run: commandSetup },
    [Command.Copy]: { value: values.copy, run: () => commandCopy(overrides) },
};

// Validate command-line arguments

const commands = Object.values(commandMap).filter(({ value }) => value);
if (commands.length !== 1) {
    console.error("Choose only one command: --help, --locations, --list, --enable, --disable, --setup, or --copy.");
    process.exit(1);
}

if (values.tsv && !values.locations) {
    console.error("--tsv requires --locations.");
    process.exit(1);
}

const overrides = values.override?.trim().split(/\s+/) ?? [];
if (values.override !== undefined) {
    if (!values.copy) {
        console.error("--override requires --copy.");
        process.exit(1);
    }

    const validOverrides = overrides.filter((name) => templates.includes(name));
    const invalidOverrides = overrides.filter((name) => !templates.includes(name));

    if (invalidOverrides.length > 0 || validOverrides.length === 0) {
        console.error(
            `--override requires space-separated template names: ${templates.join(" ")}. Unknown template specified: ${invalidOverrides.join(" ")}`
        );
        process.exit(1);
    }
}

const command = commands.pop();

if (command) {
    command.run();
}
