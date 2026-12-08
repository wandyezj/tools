// @ts-check

import { deepEqual, equal, throws } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { getBranchNames, getCurrentBranch } from "./git.js";
import { report, test } from "./test.js";

/**
 * @param {() => void} callback
 */
function withTempDirectory(callback) {
    const directory = fs.mkdtempSync(path.join(tmpdir(), "tools-git-test-"));
    const previousDirectory = process.cwd();
    try {
        process.chdir(directory);
        callback();
    } finally {
        process.chdir(previousDirectory);
        fs.rmSync(directory, { recursive: true, force: true });
    }
}

test("getCurrentBranch returns the branch name before and after the first commit", () => {
    withTempDirectory(() => {
        execFileSync("git", ["init", "--initial-branch=feature/test"], { stdio: "pipe" });
        equal(getCurrentBranch(), "feature/test");
        execFileSync(
            "git",
            [
                "-c",
                "user.name=Test",
                "-c",
                "user.email=test@example.com",
                "-c",
                "commit.gpgsign=false",
                "commit",
                "--allow-empty",
                "-m",
                "Initial commit",
            ],
            { stdio: "pipe" }
        );
        equal(getCurrentBranch(), "feature/test");
        execFileSync("git", ["checkout", "--detach"], { stdio: "pipe" });
        equal(getCurrentBranch(), "");
    });
});

test("getCurrentBranch accepts a repository path without changing the working directory", () => {
    withTempDirectory(() => {
        const directory = path.join(process.cwd(), "repository with spaces");
        execFileSync("git", ["init", "--initial-branch=feature/path", directory], { stdio: "pipe" });
        const previousDirectory = process.cwd();
        equal(getCurrentBranch(directory), "feature/path");
        equal(process.cwd(), previousDirectory);
    });
});

test("getBranchNames lists only local branches, including when HEAD is detached", () => {
    withTempDirectory(() => {
        const directory = path.join(process.cwd(), "repository with spaces");
        execFileSync("git", ["init", "--initial-branch=main", directory], { stdio: "pipe" });
        deepEqual(getBranchNames(directory), []);
        execFileSync(
            "git",
            [
                "-c",
                "user.name=Test",
                "-c",
                "user.email=test@example.com",
                "-c",
                "commit.gpgsign=false",
                "commit",
                "--allow-empty",
                "-m",
                "Initial commit",
            ],
            { cwd: directory, stdio: "pipe" }
        );
        execFileSync("git", ["branch", "feature/nested/name"], { cwd: directory, stdio: "pipe" });
        execFileSync("git", ["update-ref", "refs/remotes/origin/remote-only", "HEAD"], {
            cwd: directory,
            stdio: "pipe",
        });
        deepEqual(getBranchNames(directory).sort(), ["feature/nested/name", "main"]);
        execFileSync("git", ["checkout", "--detach"], { cwd: directory, stdio: "pipe" });
        process.chdir(directory);
        deepEqual(getBranchNames().sort(), ["feature/nested/name", "main"]);
    });
});

test("branch helpers throw outside a repository or for a missing path", () => {
    withTempDirectory(() => {
        throws(() => getCurrentBranch(), /not a git repository/i);
        throws(() => getCurrentBranch(path.join(process.cwd(), "missing")), /ENOENT/);
        throws(() => getBranchNames(), /not a git repository/i);
        throws(() => getBranchNames(path.join(process.cwd(), "missing")), /ENOENT/);
    });
});

report();
