// The inspector's form, derived from a node type's `input_schema` (a JSON Schema subset).
//
// Beyond the standard keywords: `format: "textarea"` or `"expression"` (or `x-ottili-widget`)
// pick the control, `x-ottili-title` / `x-ottili-description` / `x-ottili-enum` carry `{ en, de }`
// words.

export type FieldKind =
  | 'string'
  | 'long'
  | 'expression'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'enum'
  | 'list'
  | 'json';

export interface FieldSpec {
  readonly name: string;
  readonly kind: FieldKind;
  readonly required: boolean;
  readonly title: string;
  readonly description?: string | undefined;
  readonly options?: readonly { readonly value: string; readonly label: string }[] | undefined;
  readonly min?: number | undefined;
  readonly max?: number | undefined;
}

type Schema = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Schema =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const words = (value: unknown, german: boolean): string | undefined => {
  if (!isRecord(value)) return undefined;
  const text = value[german ? 'de' : 'en'] ?? value['en'];
  return typeof text === 'string' ? text : undefined;
};

export const humanize = (name: string): string => {
  const text = name
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

function kindOf(property: Schema): FieldKind {
  if (Array.isArray(property['enum'])) return 'enum';
  const type = property['type'];
  const widget = property['x-ottili-widget'] ?? property['format'];
  if (type === 'boolean') return 'boolean';
  if (type === 'integer') return 'integer';
  if (type === 'number') return 'number';
  if (type === 'array')
    return isRecord(property['items']) && property['items']['type'] === 'string' ? 'list' : 'json';
  if (type === 'object') return 'json';
  if (widget === 'expression') return 'expression';
  if (widget === 'textarea' || widget === 'multiline') return 'long';
  if (typeof property['maxLength'] === 'number' && property['maxLength'] > 200) return 'long';
  return 'string';
}

export function fieldsOf(schema: Schema | undefined, german = false): readonly FieldSpec[] {
  const properties = schema?.['properties'];
  if (!isRecord(properties)) return [];
  const required = new Set(
    Array.isArray(schema?.['required']) ? (schema['required'] as unknown[]) : [],
  );
  return Object.entries(properties).map(([name, raw]) => {
    const property = isRecord(raw) ? raw : {};
    const kind = kindOf(property);
    const names = isRecord(property['x-ottili-enum']) ? property['x-ottili-enum'] : {};
    const title =
      words(property['x-ottili-title'], german) ??
      (typeof property['title'] === 'string' ? property['title'] : humanize(name));
    const description =
      words(property['x-ottili-description'], german) ??
      (typeof property['description'] === 'string' ? property['description'] : undefined);
    return {
      name,
      kind,
      required: required.has(name),
      title,
      ...(description === undefined ? {} : { description }),
      ...(kind === 'enum'
        ? {
            options: (property['enum'] as unknown[]).map((value) => ({
              value: String(value),
              label: words(names[String(value)], german) ?? humanize(String(value)),
            })),
          }
        : {}),
      ...(typeof property['minimum'] === 'number' ? { min: property['minimum'] } : {}),
      ...(typeof property['maximum'] === 'number' ? { max: property['maximum'] } : {}),
    };
  });
}

/** The value of an enum field as the schema types it (a `<select>` only knows text). */
export function enumValue(schema: Schema | undefined, name: string, text: string): unknown {
  const properties = schema?.['properties'];
  const property = isRecord(properties) ? properties[name] : undefined;
  const values = isRecord(property) && Array.isArray(property['enum']) ? property['enum'] : [];
  return values.find((value) => String(value) === text) ?? text;
}
