// The Ottili kit — Business: a list as a file a spreadsheet opens correctly in the reader's language.
import { currencyOf, fieldText, isEmpty } from './field-text.js';
import type { Field, ObjectDefinition, Row } from './registry.js';
import type { BusinessSource, ListRequest } from './source.js';
import { currencyDigits, inputText, QUANTITY_DIGITS, RATE_DIGITS } from './values.js';
import { german, say } from './words.js';

/** Numbers without unit or thousands marks, so they can be added up; everything else as on screen. */
function exported(field: Field, row: Row): string {
  const value = row[field.id];
  if (isEmpty(value)) return '';
  if (field.type === 'money') {
    const digits = currencyDigits(currencyOf(field, row));
    return inputText(Number(value), digits, digits);
  }
  if (field.type === 'quantity') return inputText(Number(value), QUANTITY_DIGITS, 0);
  if (field.type === 'rate') return inputText(Number(value), RATE_DIGITS, 0);
  if (field.type === 'number') return String(value);
  if (field.type === 'date') return String(value).slice(0, 10);
  const text = fieldText(field, row);
  // A spreadsheet runs text that starts like a formula. Names and notes come from strangers.
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

const NUMBERS = ['money', 'quantity', 'rate', 'number'];
export function csvOf(fields: readonly Field[], rows: readonly Row[]): string {
  // German spreadsheets write the decimal comma and therefore separate columns by semicolon.
  const separator = german() ? ';' : ',';
  const cell = (text: string): string => (text.includes(separator) || /["\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);
  const columns = fields.flatMap((field) => {
    const own = { head: say(field.label), text: (row: Row) => exported(field, row) };
    // An amount without its currency is not an amount.
    return field.type === 'money' && 'field' in field.currency ? [own, { head: '', text: (row: Row) => (isEmpty(row[field.id]) ? '' : currencyOf(field, row)) }] : [own];
  });
  return [columns.map((column) => cell(column.head)), ...rows.map((row) => columns.map((column) => cell(column.text(row))))].map((line) => line.join(separator)).join('\r\n');
}
export const isNumberColumn = (field: Field): boolean => NUMBERS.includes(field.type);

export const EXPORT_LIMIT = 10_000;
/** Everything the list would show, page by page. `cut` when there is more than one file should hold. */
export async function collect(source: BusinessSource, object: ObjectDefinition, request: Omit<ListRequest, 'cursor' | 'limit'>, signal: AbortSignal): Promise<{ rows: Row[]; cut: boolean }> {
  const rows: Row[] = [];
  let cursor: string | null = null;
  do {
    const page = await source.list(object, { ...request, cursor, limit: 200 }, signal);
    rows.push(...page.rows);
    cursor = page.next;
  } while (cursor !== null && rows.length < EXPORT_LIMIT);
  return { rows: rows.slice(0, EXPORT_LIMIT), cut: cursor !== null || rows.length > EXPORT_LIMIT };
}

export function download(name: string, text: string, type = 'text/csv;charset=utf-8'): void {
  // The mark at the start tells spreadsheets that umlauts are UTF-8.
  const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
