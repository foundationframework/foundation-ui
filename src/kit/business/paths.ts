// The Ottili kit — Business: where a record lives.
import type { ObjectDefinition, Row } from './registry.js';

export const recordPath = (object: ObjectDefinition, row: Row): string => `${object.path}/${encodeURIComponent(String(row['id']))}`;
