// @ts-check

import { parseArgs } from "node:util";

/** @type {string} */
export const manual = `hello - Print a greeting and echo the supplied arguments.

Usage:
    t hello [...]

Used to test what arguments are passed through tooling to a script.

Examples:
    t hello
    t hello world --example
`;

if (import.meta.main) {
    // Special case where we do not use parseArgs and just take all command-line arguments as parameters.
    const parameters = process.argv.slice(2);

    console.log("hello");
    console.log("parameters:");
    console.log(parameters);
}
