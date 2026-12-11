# Script manuals

- `t manual --list` lists documented scripts and a one-line description of each.
- `t manual hello` prints the manual for `hello`. Leave off `.js`.
- `t manual` or `t manual --help` shows help.

The list includes only registered scripts, not every script in the repository.
Use `--list`, `--help`, or a script name alone; do not combine them.
Unknown names, unknown options, and extra arguments write an error to stderr
and exit with code 1.

## Write a manual

Export a string named `manual`. Start with a simple, one-sentence description
without the script name. Use a template literal for multiline text.
Include usage, arguments, effects, and examples so the manual stays with the code.

```js
// @ts-check

/** @type {string} */
export const manual = `Describe the script.

Usage:
    t example [arguments...]`;

if (import.meta.main) {
    // Parse arguments and run the script here.
}
```

Use JSDoc for the string type in JavaScript, not TypeScript syntax.

## Make imports safe

Importing a script must not run its command, parse arguments, print output,
or change the system. Put command execution inside `if (import.meta.main)`.
Its dependencies must also be safe to import.

This guard requires Node.js 22.18+ on the 22.x line, or 24.2+.

Use `hello.js` as a model. It prints a greeting and echoes arguments unchanged,
including strings that look like options.

## Register a script

Once a script is safe to import, add its name without `.js` to the `scripts`
array in `manual.js`, such as `["hello", "manual"]`. Each name identifies
a JavaScript file in the same directory. The list is shown alphabetically.

Registration is explicit: the command does not scan files or parse source code.

- Listing imports every registered script.
- Reading a manual imports only the requested script.
- Help imports no other scripts.

Imports resolve relative to `manual.js`, not the working directory.
The command rejects unregistered names before importing and checks that each
`manual` export is a string. Missing modules or invalid exports cause an error
and exit code 1.

## Test

Run the focused checks with `node manual.test.js`.
