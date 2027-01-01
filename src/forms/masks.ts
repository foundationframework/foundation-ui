'use client';
// @ottili/foundation-ui — subpath "./forms/masks"
//
// Input masks for the fields that have a regulated shape: IBAN, VAT identification number,
// German postcode (PLZ) and German phone number. Masks are a *display* concern: they transform
// what the user typed into a canonical form on the way in and back into a value on the way out.
// They never validate — `validation.ts` does that, and a mask that also rejected would hide a
// real error behind a mask the user cannot read.

export interface MaskResult {
  /** The value as it should appear in the control. */
  readonly display: string;
  /** The canonical, machine-stable value (digits and letters only, uppercase). */
  readonly value: string;
  /** Character positions that were inserted by the mask, not typed by the user. */
  readonly maskedPositions: ReadonlyArray<number>;
}

/** IBAN: groups of 4 characters separated by spaces, e.g. DE89 3704 0044 0532 0130 00. */
const IBAN_GROUP = 4;

function groupPositions(length: number, group: number): ReadonlyArray<number> {
  const positions: number[] = [];
  for (let i = group; i < length; i += group) positions.push(i);
  return positions;
}

function buildGrouped(value: string, positions: ReadonlyArray<number>): string {
  const out: string[] = [];
  let cursor = 0;
  for (let i = 0; i < value.length; i++) {
    if (cursor < positions.length && positions[cursor] === i) {
      out.push(' ');
      cursor++;
    }
    out.push(value[i]);
  }
  return out.join('');
}

/**
 * Mask an IBAN.
 *
 * The country code and check digits stay in place (they are what a reader recognises); the rest
 * is grouped. The value is the IBAN with whitespace removed and uppercased — that is the form a
 * bank and a payment gateway accept.
 */
export function maskIban(raw: string): MaskResult {
  const value = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const positions = groupPositions(value.length, IBAN_GROUP);
  return { display: buildGrouped(value, positions), value, maskedPositions: positions };
}

/**
 * Mask a VAT identification number.
 *
 * DE: `DE123456789` (country prefix + 9 digits). Other member states keep their own shape, so
 * the mask is the country prefix plus the digits that follow, with no grouping. The canonical
 * value is the raw identifier, uppercased, whitespace removed.
 */
export function maskVatId(raw: string): MaskResult {
  const value = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return { display: value, value, maskedPositions: [] };
}

/** German postcode: exactly 5 digits, no separators. */
export function maskGermanPostcode(raw: string): MaskResult {
  const value = raw.replace(/\D/g, '').slice(0, 5);
  return { display: value, value, maskedPositions: [] };
}

/**
 * Mask a German phone number.
 *
 * German numbers are written without a leading `0` in the national format and with `+49` in the
 * international one. The mask groups the digits into the familiar 3-2-2 / 3-3-2 shape only once
 * the number is long enough to need it; short numbers stay as typed so a 5-digit extension still
 * reads naturally. The canonical value is the digits with a leading `0` for national dialling.
 */
export function maskGermanPhone(raw: string): MaskResult {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 0) return { display: '', value: '', maskedPositions: [] };
  const national = digits.startsWith('0') ? digits : `0${digits}`;
  const groups: number[] = [];
  if (national.length <= 3) groups.push(national.length);
  else if (national.length <= 6) groups.push(3, national.length - 3);
  else if (national.length <= 9) groups.push(3, 3, national.length - 6);
  else groups.push(3, 3, 3, national.length - 9);
  const positions: number[] = [];
  let at = 0;
  for (let i = 0; i < groups.length - 1; i++) {
    at += groups[i];
    positions.push(at);
  }
  return { display: buildGrouped(national, positions), value: national, maskedPositions: positions };
}

/** Remove every mask character from a display string. */
export function unmask(display: string): string {
  return display.replace(/[^A-Z0-9]/gi, '').toUpperCase();
}
