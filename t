#!/usr/bin/env node

// Load alias.js script
const { runAlias } = require("./alias.js");

runAlias(process.argv.slice(2), { emit: false, inline: false });
