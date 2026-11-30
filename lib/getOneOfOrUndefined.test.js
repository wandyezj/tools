// @ts-check

import { equal } from "node:assert/strict";
import { getOneOfOrUndefined } from "./getOneOfOrUndefined.js";
import { report, test } from "./test.js";

test("returns numeric union members without coercing unknown values", () => {
    /** @type {readonly (0 | 1)[]} */
    const validValues = [0, 1];
    /** @type {0 | 1 | undefined} */
    const result = getOneOfOrUndefined(1, validValues);
    equal(result, 1);
    equal(getOneOfOrUndefined(0, validValues), 0);
    for (const value of ["0", "1", true, false, null, undefined, {}, [], 2, 0.5, NaN]) {
        equal(getOneOfOrUndefined(value, validValues), undefined);
    }
});

test("returns string union members using case-sensitive matching", () => {
    /** @type {readonly ("on" | "off")[]} */
    const validValues = ["on", "off"];
    /** @type {"on" | "off" | undefined} */
    const result = getOneOfOrUndefined("off", validValues);
    equal(result, "off");
    equal(getOneOfOrUndefined("on", validValues), "on");
    equal(getOneOfOrUndefined("ON", validValues), undefined);
    equal(getOneOfOrUndefined(1, validValues), undefined);
});

test("supports mixed unions and returns undefined for empty allowed values", () => {
    /** @type {readonly (0 | "auto")[]} */
    const validValues = [0, "auto"];
    /** @type {0 | "auto" | undefined} */
    const result = getOneOfOrUndefined("auto", validValues);
    equal(result, "auto");
    equal(getOneOfOrUndefined(0, validValues), 0);
    equal(getOneOfOrUndefined("0", validValues), undefined);
    equal(getOneOfOrUndefined("auto", []), undefined);
});

test("returns NaN when it is explicitly allowed", () => {
    equal(getOneOfOrUndefined(NaN, [NaN]), NaN);
});

report();
