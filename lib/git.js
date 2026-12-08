// @ts-check

import { execFileSync } from "node:child_process";

/**
 * Get a directory's Git branch
 *
 * @param {string | undefined} [directory=undefined] directory within the repository.
 * @returns {string} The current branch name, or an empty string for detached HEAD.
 * @throws if Git fails or the directory is not in a repository.
 */
export function getCurrentBranch(directory = undefined) {
    const currentBranch = execFileSync("git", ["branch", "--show-current"], {
        cwd: directory,
        encoding: "utf8",
    }).trim();
    return currentBranch;
}

/**
 * Get all local branch names.
 *
 * @param {string | undefined} [directory=undefined] directory within a repository.
 * @returns {string[]} All local branch names.
 * @throws if Git fails or the directory is not in a repository.
 */
export function getBranchNames(directory = undefined) {
    const output = execFileSync("git", ["for-each-ref", "--format=%(refname:lstrip=2)", "refs/heads/"], {
        cwd: directory,
        encoding: "utf8",
    }).trim();
    return output ? output.split(/\r?\n/) : [];
}
