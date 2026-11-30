// @ts-check

/**
 * Print a non-empty rectangular table of strings.
 * @param {string[][]} rows
 * @param {boolean} tsv Use tabs instead of aligned spaces.
 */
export function printTable(rows, tsv) {
    const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => row[column].length)));
    for (const row of rows) {
        console.log(tsv ? row.join("\t") : row.map((cell, column) => cell.padEnd(widths[column])).join("  "));
    }
}
