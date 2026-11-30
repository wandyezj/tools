// @ts-check

/**
 * Returns the value if it is one of the allowed values, otherwise returns undefined.
 * @template {number | string} T
 * @param {unknown} value
 * @param {readonly T[]} validValues
 * @returns {T | undefined}
 */
export function getOneOfOrUndefined(value, validValues) {
    /** @type {readonly unknown[]} */
    const allowedValues = validValues;

    if (allowedValues.includes(value)) {
        return /** @type {T} */ (value);
    }

    return undefined;
}
