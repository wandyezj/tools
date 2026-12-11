# Repository instructions

## Documentation

- Do not update `README.md`.

## JavaScript files

- Prefer `.js` over `.cjs` for JavaScript files, including CommonJS scripts.
- Add `// @ts-check` at the top of JavaScript files, immediately after the shebang if one is present.
- Use `const` or `let` for variable declarations; never use `var` unless there is a compelling, documented reason.
- Prefer backtick template literals for multiline strings instead of breaking strings up across lines (such as with string concatenation or `.join("\n")`).
- Prefer array `.includes()` checks over chained equality or inequality comparisons against multiple values (for example, `!["main", "master", currentBranch].includes(branch)`).

## JavaScript imports

- Keep static `import` statements and `require()` declarations at the top of the file, grouped with the other imports.
- For `fs` and `path` (including their `node:` forms), keep namespace imports such as `import * as fs from 'node:fs'` and `import * as path from 'node:path'`, or whole-module bindings such as `const fs = require('node:fs')` and `const path = require('node:path')`. For other modules, prefer named imports or destructured `require()` calls for only the functions used.
- Do not place `require()` calls inside functions for dependencies that can be imported at module scope.

## JavaScript argument parsing

- Use `parseArgs` from `node:util` for all command-line argument parsing in JavaScript files instead of manually parsing `process.argv`.

## JavaScript naming conventions

- Use camelCase for constant names, for example `constantName`.

## JavaScript formatting conventions

- Separate fields in interfaces, types, and classes with a blank line.
- Separate enum fields with a blank line.
- Format comments on enum fields as multiline block comments using `/*`, with the message on its own ` * ` line and ` */` on a separate line. Do not use single-line comments or `/**` for enum fields.

```typescript
enum EnumName {
    /*
     * Description of field A.
     */
    FieldNameA = "FieldNameA",

    /*
     * Description of field B.
     */
    FieldNameB = "FieldNameB",
}
```





## Testing

- Place test files alongside the code under test using the `<name>.test.js` naming convention (for example, `lib/<name>.test.js`).
- Use the `test(name, () => { ... })` and `report()` helpers from `lib/test.js` together with named assertions from `node:assert/strict`.
- Call `report()` at the end of each test file so pass/fail results and a summary are logged, and run test scripts directly with `node <path>.test.js`.

## Windows automation

- Do not use PowerShell in implementations or development commands.
- Prefer Node.js and built-in Windows commands, using `cmd.exe` when a shell is needed.
