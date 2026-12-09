// @ts-check

import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { getBranchNames, getCurrentBranch } from "./lib/git.js";

const { values } = parseArgs({
    options: {
        help: { type: "boolean", short: "h" },
    },
});

if (values.help) {
    console.log(`Usage: node git-branch-cleanup.js
Force-delete local branches in the current repository, including unmerged branches.
Keep main, master, and the current branch. Remote branches are not changed.`);
} else {
    const currentBranch = getCurrentBranch();
    const branches = getBranchNames().filter(
        (branch) => !["main", "master", currentBranch].includes(branch)
    );

    for (const branch of branches) {
        execFileSync("git", ["branch", "-D", "--", branch], { stdio: "inherit" });
    }

    if (branches.length === 0) {
        console.log("No local branches to delete.");
    }
}
