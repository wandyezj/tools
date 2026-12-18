// Handle aliases

const { spawnSync } = require("node:child_process");
const path = require("path");
const fs = require("fs");
const { parseArgs } = require("util");
const { getConfig } = require("./lib/getConfig");
const { platformName, isWindows, isMac, isLinux } = require("./lib/platform");
const { expandPercentEnvVariables } = require("./lib/expandPercentEnvVariables");

/** @param {string} command */
function runCommand(command) {
    const result = spawnSync(command, { shell: true, stdio: "inherit" });
    if (result.error) {
        console.error(result.error.message);
    } else if (result.signal) {
        console.error(`Command terminated by signal: ${result.signal}`);
    }
    process.exitCode = result.status ?? 1;
}

/**
 * @typedef {object} AliasConfig
 * @property {Record<string, string | { inline?: boolean, env?: boolean, windows: string, mac: string, linux: string }>} alias
 */

/**
 * @returns {AliasConfig} The merged alias configuration.
 */
function getAliasConfig() {
    /**
     * @param {AliasConfig} previous
     * @param {AliasConfig} current
     * @returns {AliasConfig} The merged configuration object.
     */
    function reduceConfig(previous, current) {
        // alias from both previous and current configurations are merged into a single object.
        const alias = { ...(previous.alias || {}), ...(current.alias || {}) };
        return {
            ...previous,
            ...current,
            alias,
        };
    }
    const aliasConfig = getConfig(__dirname, "alias", { reduceConfig });
    return aliasConfig;
}

/**
 * @param {string[]} parameters
 * @param {{ emit: boolean, inline: boolean }} options
 */
function runAlias(parameters, { emit, inline }) {
    const aliases = getAliasConfig().alias || {};

    const [aliasName, ...others] = parameters;

    let script = aliasName;
    let args = others;

    let alias = aliases[aliasName];
    let aliasInline = false;
    let aliasEnv = false;
    if (alias !== undefined) {
        if (typeof alias === "object" && alias !== null) {
            aliasInline = alias.inline === true;
            aliasEnv = alias.env === true;
            alias = alias[platformName];
        }

        if (typeof alias !== "string") {
            console.error(`invalid alias [${aliasName}]`);
            process.exit(0);
        }

        // Found an alias.
        args = alias.split(" ");
        script = args.shift();
        args.push(...others);
    }

    if (aliasEnv) {
        script = expandPercentEnvVariables(script);
        args = args.map(expandPercentEnvVariables);
    }

    if (aliasInline) {
        if (isWindows) {
            // Print to run in the cmd shell
            const allArgs = [emit ? "emit" : "run", script, ...args];
            const command = allArgs.join(" ");
            process.stdout.write(command);
            return;
        } else if (isMac || isLinux) {
            // run alias
            const allArgs = [script, ...args];
            const command = allArgs.join(" ");
            runCommand(command);
            return;
        }
    }

    // priority order
    const scripts = [
        { name: `${script}.js`, commandPrefix: "node.exe", available: isWindows },
        { name: `${script}.js`, commandPrefix: "node", available: isMac || isLinux },
        { name: `${script}.cmd`, commandPrefix: "cmd.exe /c", available: isWindows },
    ].filter(({ available, name }) => available && fs.existsSync(path.join(__dirname, name)));

    if (scripts.length === 0) {
        console.error(`script [${script}] not found`);
        process.exit(0);
    }

    const { name, commandPrefix } = scripts[0];

    const scriptPath = path.join(__dirname, name);
    const command = `${commandPrefix} ${scriptPath} ${args.join(" ")}`;
    //console.log(command)

    if (isWindows) {
        if (inline || emit) {
            process.stdout.write(`${emit ? "emit" : "run"} ${command}`);
            return;
        } else {
            // run alias
            runCommand(command);
        }
    } else if (isMac || isLinux) {
        if (emit) {
            process.stdout.write(`${command}`);
            return;
        } else {
            // run alias
            runCommand(command);
        }
    }
}

function main(args) {
    const { values, positionals: parameters } = parseArgs({
        args,
        options: {
            ["show-config"]: {
                type: "boolean",
                default: false,
            },
            emit: {
                type: "boolean",
                default: false,
            },
            inline: {
                type: "boolean",
                default: false,
            },
        },
        allowPositionals: true,
        strict: false,
    });

    const { emit, inline } = values;

    if (parameters.length === 0) {
        console.log("usage: [alias] [parameters]");
        process.exit(0);
    }

    runAlias(parameters, { emit, inline });
}

// Test if this is the entry point

if (require.main === module) {
    main(process.argv.slice(2));
}

module.exports = { main, runAlias };
