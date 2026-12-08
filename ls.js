// @ts-check

const fs = require("fs");
const { parseArgs } = require("node:util");

const { values } = parseArgs({
    options: {
        dirs: { type: "boolean" },
        files: { type: "boolean" },
        help: { type: "boolean" },
    },
});

if (values.help) {
    console.log(`Usage: node ls.js [--dirs] [--files] [--help]

List entries in the current directory.

Options:
  --dirs   List only directories.
  --files  List only regular files.
  --help   Show this help and exit.

Without filters, list all entries. 
With both filters, list directories and regular files.`);
    process.exit(0);
}

const show = [values.dirs ? "dirs" : undefined, values.files ? "files" : undefined].filter(Boolean);

if (show.length === 0) {
    show.push("dirs", "files");
}

const showDirs = show.includes("dirs");
const showFiles = show.includes("files");

fs.readdir(".", { withFileTypes: true }, (error, files) => {
    if (error) {
        console.error(`Error reading directory: ${error.message}`);
        return;
    }

    files.forEach((file) => {
        if ((showDirs && file.isDirectory()) || (showFiles && file.isFile())) {
            console.log(file.name);
        }
    });
});
