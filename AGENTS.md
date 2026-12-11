# Repository instructions

## Documentation

- Do not update `README.md`.
- Always use the `t` launcher for tool command examples and usage text (for example, `t manual hello` instead of `node manual.js hello`).
- Start each script's manual with a simple, one-sentence description without the script name.

## Style guides

- For JavaScript, follow [JavaScript style](docs/style/javascript.md).
- For TypeScript, follow [TypeScript style](docs/style/typescript.md).
- For Node.js, follow [Node.js style](docs/style/node.md).


## Testing

- Place test files alongside the code under test using the `<name>.test.js` naming convention (for example, `lib/<name>.test.js`).
- Use the `test(name, () => { ... })` and `report()` helpers from `lib/test.js` together with named assertions from `node:assert/strict`.
- Call `report()` at the end of each test file so pass/fail results and a summary are logged, and run test scripts directly with `node <path>.test.js`.

## Windows automation

- Do not use PowerShell in implementations or development commands.
- Prefer Node.js and built-in Windows commands, using `cmd.exe` when a shell is needed.
