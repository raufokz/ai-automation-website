/** Small CSV reader and writer (RFC 4180 quoting), safe for spreadsheets. */

const FORMULA_START = /^[=+\-@\t\r]/;

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  // Excel in many locales saves with semicolons.
  const header = source.slice(0, source.indexOf("\n") + 1 || source.length);
  const delimiter = header.split(";").length > header.split(",").length ? ";" : ",";

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }

  // Undo the apostrophe `toCsv` adds in front of formula-like values.
  return rows
    .map((cells) => cells.map((value) => (value.startsWith("'") && FORMULA_START.test(value.slice(1)) ? value.slice(1) : value)))
    .filter((cells) => cells.some((value) => value.trim()));
}

export function toCsv(rows: (string | number)[][]): string {
  const cell = (value: string | number) => {
    let text = String(value ?? "");
    // A leading =, +, - or @ would run as a formula when opened in Excel.
    if (typeof value === "string" && FORMULA_START.test(text)) text = `'${text}`;
    return /[",;\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}
