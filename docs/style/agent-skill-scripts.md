# Style Guide - Agent Skill Scripts


These rules apply only to scripts under `.agents/skills/`.

- Support the latest Node.js LTS release and the previous LTS release.
- Use `.mts` files and ES module syntax.
- Run scripts with Node.js's built-in type stripping, without a build step.
- Use only erasable TypeScript syntax. Do not use enums, parameter properties,
  runtime namespaces, or TypeScript import aliases.
- Use `import type` for type-only imports.
- Include file extensions in relative imports.
- Do not rely on `tsconfig.json` settings at runtime; Node.js ignores them.
- Type-check scripts separately; type stripping does not check types.

Follow the [Node.js](node.md) and [TypeScript](typescript.md) style guides.
These rules take precedence where they conflict with those guides.

- Do not use PowerShell.
- Specify commands in `text` blocks.

- Break long scripts into clear steps, use comments to explain each step.
- Use clearly named helper functions.

- Do not make the script more complex in order to accommodate tests for the script.

- Revise any generates skills with William Zinsser in mind.
