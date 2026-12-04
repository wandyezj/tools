// @ts-check

// Copy template configs and modify them
const path = require("node:path");
const fs = require("node:fs");
const { parseArgs } = require("node:util");
const { ensureDirectoryExists } = require("./lib/ensureDirectoryExists");
const { printTable } = require("./lib/printTable");
const { getConfigs, getConfigSearch, getConfigIds, getToolsConfig, readConfigEntry } = require("./lib/getConfig.js");

const templates = ["alias", "create-branch", "git-repository-manager", "scheduled-task"];

function commandHelp() {
    console.log(`Usage:
    t config -- [options]
    node config.js [options]

Options:
    --help, -h   Show this help.
    --locations  Show all search locations, enable status, and config existence.
        --tsv        Use tab-separated output with --locations (default: aligned spaces).
    --list       List enabled search paths for each command template.
    --copy       Copy missing command templates to %r%/.config.
                             Requires r to point to an existing directory; preserves existing files.
        --override   space separated template names to overwrite, even if they exist.
                     Names: ${templates.join(" ")}.

Markers:
    . in enable means the location is enabled.
    . x + means the config exists with version x and meets the repository minimum.
    . x - means the config exists but is below the minimum and will be skipped.
    The minimum-version table shows the required version for each command.
    ? means the version is missing or invalid; it counts as 0 for minimum checks.
    Blank cells mean disabled or missing, respectively.

Examples:
    t config -- --locations
    t config -- --locations --tsv
    t config -- --list
    t config -- --copy
    t config -- --copy --override="alias create-branch"

Choose one command: --help, --locations, --list, or --copy.
Use --tsv only with --locations.
Use --override only with --copy.`);
}

/**
 * @param {{ exists: boolean, config: undefined | { version: number | undefined }, valid: boolean }} entry
 */
function configMarker({ exists, config, valid }) {
    const status = valid ? "+" : "-";
    const version = config && typeof config.version === "number" ? `${config.version}` : "?";
    return exists ? `. ${version} ${status}` : "";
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
            return configMarker(config);
        });
        rows.push([id, directory, enabled ? "." : "", ...markers]);
    }
    printTable(rows, tsv);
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

    // Copy the search config template into tools without overwriting an existing config.
    const searchTemplatePath = path.join(__dirname, "config.config.template.json");
    const searchConfigPath = path.join(__dirname, "config.config.json");
    if (!fs.existsSync(searchConfigPath)) {
        console.log("Copy: config.config.template.json -> config.config.json");
        fs.copyFileSync(searchTemplatePath, searchConfigPath);
    }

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
    Copy: "Copy",
});

const { values } = parseArgs({
    options: {
        help: { type: "boolean", short: "h", default: false },
        locations: { type: "boolean", default: false },
        tsv: { type: "boolean", default: false },
        list: { type: "boolean", default: false },
        copy: { type: "boolean", default: false },
        override: { type: "string" },
    },
});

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
    [Command.Copy]: { value: values.copy, run: () => commandCopy(overrides) },
};

// Validate command-line arguments

const commands = Object.values(commandMap).filter(({ value }) => value);
if (commands.length !== 1) {
    console.error("Choose only one command: --help, --locations, --list, or --copy.");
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
