# Style Guide - JavaScript 

- Add `// @ts-check` at the top of JavaScript files, immediately after the shebang if one is present.
- Use `const` or `let` for variable declarations; never use `var` unless there is a compelling, documented reason.
- Prefer backtick template literals for multiline strings instead of breaking strings up across lines (such as with string concatenation or `.join("\n")`).
- Prefer array `.includes()` checks over chained equality or inequality comparisons against multiple values (for example, `!["main", "master", currentBranch].includes(branch)`).


## Naming conventions

- Use camelCase for constant names, for example `constantName`.


## Imports

- Keep static `import` statements and `require()` declarations at the top of the file, grouped with the other imports.
- For `fs` and `path` (including their `node:` forms), keep namespace imports such as `import * as fs from 'node:fs'` and `import * as path from 'node:path'`, or whole-module bindings such as `const fs = require('node:fs')` and `const path = require('node:path')`. For other modules, prefer named imports or destructured `require()` calls for only the functions used.
- Do not place `require()` calls inside functions for dependencies that can be imported at module scope.