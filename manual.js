// @ts-check

import { parseArgs } from "node:util";

const scripts = ["hello", "manual"];

/** @type {string} */
export const manual = `List documented scripts or read a script's manual.

Usage:
    t manual
    t manual --list
    t manual <script>
    t manual --help

With no arguments, shows this help.
Use --list to list registered scripts and their first manual line.
Use a script name without the .js extension to read its complete manual.
Only explicitly registered scripts are listed.

Examples:
    t manual --list
    t manual hello`;

/** @param {string} name */
async function loadManual(name) {
    const { manual: text } = await import(new URL(`./${name}.js`, import.meta.url).href);
    if (typeof text !== "string") {
        throw new Error(`Script "${name}" must export a manual string.`);
    }
    return text;
}

async function main() {
    const { values, positionals } = parseArgs({
        options: {
            help: { type: "boolean", short: "h" },
            list: { type: "boolean" },
        },
        allowPositionals: true,
    });

    if (
        positionals.length > 1 ||
        ((values.help || values.list) && positionals.length > 0) ||
        (values.help && values.list)
    ) {
        throw new Error("Use t manual [script], t manual --list, or t manual --help.");
    }

    if (values.help || (!values.list && positionals.length === 0)) {
        console.log(manual);
    } else if (values.list) {
        for (const name of [...scripts].sort()) {
            const text = await loadManual(name);
            // Show first line of the manual for the script
            console.log(`${name}\t${text.split(/\r?\n/, 1)[0]}`);
        }
    } else {
        const name = positionals[0];
        if (!scripts.includes(name)) {
            throw new Error(`No manual registered for "${name}". Run t manual --list to list supported scripts.`);
        }
        console.log(await loadManual(name));
    }
}

if (import.meta.main) {
    main().catch((error) => {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
    });
}
