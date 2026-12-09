// @ts-check

import { deepEqual, equal, match, notEqual } from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { getBranchNames, getCurrentBranch } from "./lib/git.js";
import { report, test } from "./lib/test.js";

const script = fileURLToPath(new URL("./git-branch-cleanup.js", import.meta.url));

/** @param {(directory: string) => void} callback */
function withDirectory(callback) {
    const directory = fs.mkdtempSync(path.join(tmpdir(), "tools-branch-cleanup-"));
    try {
        callback(directory);
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
}

/**
 * @param {string} directory
 * @param {string[]} args
 */
function git(directory, args) {
    return execFileSync("git", args, { cwd: directory, encoding: "utf8", stdio: "pipe" }).trim();
}

/** @param {string} directory */
function commit(directory) {
    git(directory, [
        "-c", "user.name=Test",
        "-c", "user.email=test@example.com",
        "-c", "commit.gpgsign=false",
        "-c", `core.hooksPath=${path.join(directory, "no-hooks")}`,
        "commit", "--allow-empty", "-m", "Test commit",
    ]);
}

/**
 * @param {string} directory
 * @param {string[]} args
 */
function runCleanup(directory, args = []) {
    return spawnSync(process.execPath, [script, ...args], { cwd: directory, encoding: "utf8" });
}

test("force-deletes unmerged local branches while preserving main, master, current, and remote refs", () => {
    withDirectory((directory) => {
        git(directory, ["init", "--initial-branch=main"]);
        commit(directory);
        git(directory, ["branch", "master"]);
        git(directory, ["branch", "feature/current"]);
        git(directory, ["checkout", "-b", "feature/unmerged"]);
        commit(directory);
        git(directory, ["checkout", "feature/current"]);
        git(directory, ["branch", "feature/name&echo"]);
        git(directory, ["update-ref", "refs/remotes/origin/feature/unmerged", "HEAD"]);
        const remote = git(directory, ["rev-parse", "refs/remotes/origin/feature/unmerged"]);
        fs.mkdirSync(path.join(directory, "nested directory"));
        fs.writeFileSync(path.join(directory, "untracked.txt"), "keep");

        const result = runCleanup(path.join(directory, "nested directory"));

        equal(result.status, 0, result.stderr);
        deepEqual(getBranchNames(directory).sort(), ["feature/current", "main", "master"]);
        equal(getCurrentBranch(directory), "feature/current");
        equal(git(directory, ["rev-parse", "refs/remotes/origin/feature/unmerged"]), remote);
        equal(fs.readFileSync(path.join(directory, "untracked.txt"), "utf8"), "keep");
    });
});

test("detached HEAD deletes other branches even without main or master and preserves HEAD", () => {
    withDirectory((directory) => {
        git(directory, ["init", "--initial-branch=feature/only"]);
        commit(directory);
        git(directory, ["checkout", "--detach"]);
        const head = git(directory, ["rev-parse", "HEAD"]);

        const result = runCleanup(directory);

        equal(result.status, 0, result.stderr);
        deepEqual(getBranchNames(directory), []);
        equal(git(directory, ["rev-parse", "HEAD"]), head);
        equal(getCurrentBranch(directory), "");
    });
});

test("empty repositories and repositories with only protected branches are no-ops", () => {
    withDirectory((directory) => {
        git(directory, ["init", "--initial-branch=main"]);
        for (const initialized of [false, true]) {
            if (initialized) {
                commit(directory);
                git(directory, ["branch", "master"]);
            }
            const result = runCleanup(directory);
            equal(result.status, 0, result.stderr);
            match(result.stdout, /No local branches to delete/);
            equal(getCurrentBranch(directory), "main");
        }
    });
});

test("reports failure rather than deleting a branch checked out in another worktree", () => {
    withDirectory((directory) => {
        git(directory, ["init", "--initial-branch=main"]);
        commit(directory);
        git(directory, ["worktree", "add", "-b", "feature/worktree", path.join(directory, "other")]);

        const result = runCleanup(directory);

        notEqual(result.status, 0);
        match(result.stderr, /worktree|checked out/i);
        deepEqual(getBranchNames(directory).sort(), ["feature/worktree", "main"]);
    });
});

test("rejects non-repositories and unexpected arguments, and supports help without a repository", () => {
    withDirectory((directory) => {
        const outside = runCleanup(directory);
        notEqual(outside.status, 0);
        match(outside.stderr, /not a git repository/i);
        const help = runCleanup(directory, ["--help"]);
        equal(help.status, 0, help.stderr);
        match(help.stdout, /Force-delete/);

        git(directory, ["init", "--initial-branch=main"]);
        commit(directory);
        git(directory, ["branch", "feature/keep"]);
        for (const args of [["unexpected"], ["--unknown"]]) {
            const invalid = runCleanup(directory, args);
            notEqual(invalid.status, 0);
            deepEqual(getBranchNames(directory).sort(), ["feature/keep", "main"]);
        }
    });
});

report();
