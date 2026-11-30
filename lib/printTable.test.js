// @ts-check

import { deepEqual, throws } from "node:assert/strict";
import { printTable } from "./printTable.js";
import { report, test } from "./test.js";

/**
 * @param {string[][]} rows
 * @param {boolean} tsv
 */
function captureTable(rows, tsv) {
    /** @type {string[]} */
    const lines = [];
    const log = console.log;
    console.log = (line) => lines.push(line);
    try {
        printTable(rows, tsv);
        return lines;
    } finally {
        console.log = log;
    }
}

test("printTable aligns columns using all rows and preserves empty cells", () => {
    deepEqual(captureTable([["id", "value"], ["long-id", ""], ["x", "long value"]], false), [
        "id       value     ",
        "long-id            ",
        "x        long value",
    ]);
});

test("printTable emits TSV without padding and preserves empty cells", () => {
    deepEqual(captureTable([["id", "value"], ["long-id", ""], ["", "x"]], true), [
        "id\tvalue",
        "long-id\t",
        "\tx",
    ]);
});

test("printTable preserves single-column and empty-row output", () => {
    deepEqual(captureTable([["a"], ["long"]], false), ["a   ", "long"]);
    deepEqual(captureTable([[]], false), [""]);
    deepEqual(captureTable([[]], true), [""]);
});

test("printTable requires a non-empty table", () => {
    throws(() => printTable([], false), TypeError);
    throws(() => printTable([], true), TypeError);
});

report();
