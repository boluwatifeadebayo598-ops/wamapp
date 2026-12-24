/**
 * CSV text for spreadsheets (Excel / Google Sheets). Pure, unit-tested in scripts/test-csv-format.mjs.
 * - cells that start with = + - @ (or a tab / CR) get a leading apostrophe so a spreadsheet never runs them as a formula
 *   (a name or work-log line typed by someone else must not be able to execute in HR's Excel);
 * - cells with comma, quote or newline are quoted, quotes doubled;
 * - lines end with CRLF and the text starts with a byte-order mark so Excel reads accents and symbols (₦) correctly.
 */
export type CsvColumn<T> = { header: string; value: (row: T) => string | number | null | undefined };

export function csvCell(v: string | number | null | undefined): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv<T>(columns: CsvColumn<T>[], rows: T[]): string {
  const head = columns.map((c) => csvCell(c.header)).join(',');
  const body = rows.map((r) => columns.map((c) => csvCell(c.value(r))).join(','));
  return `﻿${[head, ...body].join('\r\n')}\r\n`;
}

/** File-name safe piece: letters, digits, dash and underscore. */
export function csvFileName(prefix: string, ...parts: string[]): string {
  const safe = [prefix, ...parts].map((p) => p.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')).filter(Boolean);
  return `${safe.join('_')}.csv`;
}
