// The Ottili kit — its configuration: the language, the kit's own words, and
// what a lost session means. Plain TypeScript, no React, so a test (and a
// server) can import it.
/** The few words the kit itself says (close, retry, copied…). A product passes its own. */
export interface KitLabels {
  readonly close: string;
  readonly cancel: string;
  readonly copy: string;
  readonly copied: string;
  readonly retry: string;
  readonly show: string;
  readonly hide: string;
  readonly optional: string;
  readonly previous: string;
  readonly next: string;
  /** "{from}–{to} of {total}" */
  readonly pageRange: string;
  readonly errorTitle: string;
  /** "Reference: {id}" */
  readonly reference: string;
  readonly table: string;
  readonly chart: string;
  readonly loading: string;
  /** The landmark name of a breadcrumb trail. */
  readonly breadcrumb: string;
  /** "{count} selected" */
  readonly selected: string;
  readonly clearSelection: string;
  readonly selectAll: string;
  readonly selectRow: string;
  readonly sortAscending: string;
  readonly sortDescending: string;
  /** "Sort by {column}" */
  readonly sortBy: string;
  readonly chooseFile: string;
  readonly dropFile: string;
  readonly removeFile: string;
  /** "Up to {size}" */
  readonly maxSize: string;
  readonly fileTooLarge: string;
  readonly fileWrongType: string;
  readonly shortcuts: string;
  readonly activity: string;
  readonly showMore: string;
  readonly showLess: string;
  readonly degradedTitle: string;
  readonly degradedBody: string;
  readonly required: string;
  readonly code: string;
  readonly write: string;
  readonly preview: string;
  readonly diffAdded: string;
  readonly diffRemoved: string;
  /** "Show {count} unchanged lines" */
  readonly diffFolded: string;
  readonly diffNone: string;
  readonly stepDone: string;
  readonly stepOf: string;
  readonly finish: string;
  readonly unsaved: string;
  readonly save: string;
  readonly discard: string;
  readonly undo: string;
  readonly progressOf: string;
  readonly allDone: string;
  readonly tagAdded: string;
  readonly tagRemoved: string;
  readonly removeTag: string;
  readonly moveCard: string;
  readonly moveUp: string;
  readonly moveDown: string;
  readonly moveTo: string;
  readonly movedTo: string;
  readonly movedInto: string;
  readonly boardEmpty: string;
  readonly today: string;
  readonly previousMonth: string;
  readonly nextMonth: string;
  readonly entries: string;
  readonly moreEntries: string;
  readonly noEntries: string;
  readonly search: string;
  readonly filters: string;
  readonly noResults: string;
  readonly resetFilters: string;
  readonly change: string;
  readonly notFoundTitle: string;
  readonly notFoundBody: string;
  readonly forbiddenTitle: string;
  readonly forbiddenBody: string;
  readonly failedTitle: string;
  readonly failedBody: string;
  readonly offlineTitle: string;
  readonly offlineBody: string;
  readonly maintenanceTitle: string;
  readonly maintenanceBody: string;
}

const ENGLISH: KitLabels = {
  close: 'Close',
  cancel: 'Cancel',
  copy: 'Copy',
  copied: 'Copied to clipboard',
  retry: 'Try again',
  show: 'Show',
  hide: 'Hide',
  optional: 'optional',
  previous: 'Previous',
  next: 'Next',
  pageRange: '{from}–{to} of {total}',
  errorTitle: 'This could not be loaded',
  reference: 'Reference: {id}',
  table: 'Table',
  chart: 'Chart',
  loading: 'Loading…',
  breadcrumb: 'Breadcrumb',
  selected: '{count} selected',
  clearSelection: 'Clear selection',
  selectAll: 'Select all rows',
  selectRow: 'Select row',
  sortAscending: 'sorted ascending',
  sortDescending: 'sorted descending',
  sortBy: 'Sort by {column}',
  chooseFile: 'Choose a file',
  dropFile: 'or drop it here',
  removeFile: 'Remove file',
  maxSize: 'Up to {size}',
  fileTooLarge: 'This file is larger than allowed.',
  fileWrongType: 'This kind of file is not accepted here.',
  shortcuts: 'Keyboard shortcuts',
  activity: 'Activity',
  showMore: 'Show more',
  showLess: 'Show less',
  degradedTitle: 'Some of this is not available right now',
  degradedBody: 'What is shown is current; the rest will come back on its own.',
  required: 'required',
  code: 'Code',
  write: 'Write',
  preview: 'Preview',
  diffAdded: 'Added',
  diffRemoved: 'Removed',
  diffFolded: 'Show {count} unchanged lines',
  diffNone: 'No differences',
  stepDone: 'done',
  stepOf: 'Step {current} of {total}',
  finish: 'Finish',
  unsaved: 'Unsaved changes',
  save: 'Save',
  discard: 'Discard',
  undo: 'Undo',
  progressOf: '{done} of {total} done',
  allDone: 'All done',
  tagAdded: 'Added {name}',
  tagRemoved: 'Removed {name}',
  removeTag: 'Remove {name}',
  moveCard: 'Move “{name}”',
  moveUp: 'Move up',
  moveDown: 'Move down',
  moveTo: 'Move to',
  movedTo: '“{name}” moved to {column}, position {position}',
  movedInto: '“{name}” moved to {column}',
  boardEmpty: 'Nothing here',
  today: 'Today',
  previousMonth: 'Previous month',
  nextMonth: 'Next month',
  entries: '{count} entries',
  moreEntries: '{count} more',
  noEntries: 'Nothing on this day',
  search: 'Search',
  filters: 'Filters',
  noResults: 'Nothing matches',
  resetFilters: 'Reset filters',
  change: 'Change',
  notFoundTitle: 'This page does not exist',
  notFoundBody: 'The address may be wrong, or what was here has been moved.',
  forbiddenTitle: 'You do not have access',
  forbiddenBody: 'Ask someone who manages this workspace for access.',
  failedTitle: 'Something went wrong',
  failedBody: 'The page could not be shown. Trying again often helps.',
  offlineTitle: 'No connection',
  offlineBody: 'What you have typed is kept. It continues when the connection is back.',
  maintenanceTitle: 'Back shortly',
  maintenanceBody: 'This is being updated right now.',
};

const GERMAN: KitLabels = {
  close: 'Schließen',
  cancel: 'Abbrechen',
  copy: 'Kopieren',
  copied: 'In die Zwischenablage kopiert',
  retry: 'Erneut versuchen',
  show: 'Anzeigen',
  hide: 'Verbergen',
  optional: 'optional',
  previous: 'Zurück',
  next: 'Weiter',
  pageRange: '{from}–{to} von {total}',
  errorTitle: 'Das konnte nicht geladen werden',
  reference: 'Referenz: {id}',
  table: 'Tabelle',
  chart: 'Diagramm',
  loading: 'Wird geladen…',
  breadcrumb: 'Brotkrumen-Navigation',
  selected: '{count} ausgewählt',
  clearSelection: 'Auswahl aufheben',
  selectAll: 'Alle Zeilen auswählen',
  selectRow: 'Zeile auswählen',
  sortAscending: 'aufsteigend sortiert',
  sortDescending: 'absteigend sortiert',
  sortBy: 'Nach {column} sortieren',
  chooseFile: 'Datei auswählen',
  dropFile: 'oder hierher ziehen',
  removeFile: 'Datei entfernen',
  maxSize: 'Bis {size}',
  fileTooLarge: 'Diese Datei ist größer als erlaubt.',
  fileWrongType: 'Diese Art von Datei wird hier nicht angenommen.',
  shortcuts: 'Tastenkürzel',
  activity: 'Aktivität',
  showMore: 'Mehr anzeigen',
  showLess: 'Weniger anzeigen',
  degradedTitle: 'Ein Teil davon ist gerade nicht verfügbar',
  degradedBody: 'Was hier steht, ist aktuell; der Rest kommt von selbst zurück.',
  required: 'Pflichtfeld',
  code: 'Code',
  write: 'Schreiben',
  preview: 'Vorschau',
  diffAdded: 'Hinzugefügt',
  diffRemoved: 'Entfernt',
  diffFolded: '{count} unveränderte Zeilen zeigen',
  diffNone: 'Keine Unterschiede',
  stepDone: 'erledigt',
  stepOf: 'Schritt {current} von {total}',
  finish: 'Abschließen',
  unsaved: 'Ungespeicherte Änderungen',
  save: 'Speichern',
  discard: 'Verwerfen',
  undo: 'Rückgängig',
  progressOf: '{done} von {total} erledigt',
  allDone: 'Alles erledigt',
  tagAdded: '{name} hinzugefügt',
  tagRemoved: '{name} entfernt',
  removeTag: '{name} entfernen',
  moveCard: '„{name}“ verschieben',
  moveUp: 'Nach oben',
  moveDown: 'Nach unten',
  moveTo: 'Verschieben nach',
  movedTo: '„{name}“ nach {column} verschoben, Position {position}',
  movedInto: '„{name}“ nach {column} verschoben',
  boardEmpty: 'Nichts hier',
  today: 'Heute',
  previousMonth: 'Vorheriger Monat',
  nextMonth: 'Nächster Monat',
  entries: '{count} Einträge',
  moreEntries: '{count} weitere',
  noEntries: 'An diesem Tag ist nichts',
  search: 'Suchen',
  filters: 'Filter',
  noResults: 'Nichts gefunden',
  resetFilters: 'Filter zurücksetzen',
  change: 'Veränderung',
  notFoundTitle: 'Diese Seite gibt es nicht',
  notFoundBody: 'Die Adresse stimmt vielleicht nicht, oder der Inhalt wurde verschoben.',
  forbiddenTitle: 'Kein Zugriff',
  forbiddenBody: 'Bitte eine Person, die diesen Bereich verwaltet, um Zugriff.',
  failedTitle: 'Etwas ist schiefgelaufen',
  failedBody: 'Die Seite konnte nicht angezeigt werden. Ein neuer Versuch hilft oft.',
  offlineTitle: 'Keine Verbindung',
  offlineBody: 'Deine Eingaben bleiben erhalten. Sobald die Verbindung zurück ist, geht es weiter.',
  maintenanceTitle: 'Gleich wieder da',
  maintenanceBody: 'Hier wird gerade aktualisiert.',
};

/** The kit's own words in the release languages. A product may pass its own instead. */
export const KIT_LABELS: Readonly<Record<'en' | 'de', KitLabels>> = Object.freeze({ en: ENGLISH, de: GERMAN });

const ACCENTED: Readonly<Record<string, string>> = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Å', E: 'É', I: 'Î', O: 'Ö', U: 'Ü', c: 'ç', n: 'ñ', s: 'š', y: 'ý' };

/**
 * The pseudo-locale of a text: accented, about 40 % longer, in brackets, placeholders untouched.
 * A string a product forgot to put in its catalogue stays plain on a pseudo-locale screen, and a
 * label that overflows at +40 % overflows in German too (PB §25.9, PAT-UX-02).
 */
export function pseudo(text: string): string {
  if (text === '') return text;
  const accented = text.replace(/\{[^}]+\}|[A-Za-z]/g, (part) => (part.length > 1 ? part : ACCENTED[part] ?? part));
  const letters = text.replace(/\{[^}]+\}/g, '').length;
  return `⟦${accented}${'·'.repeat(Math.max(1, Math.round(letters * 0.4)))}⟧`;
}

/** The kit's words for a locale: `de…` German, `pseudo` the pseudo-locale of English, else English. */
export function labelsFor(locale: string): KitLabels {
  if (locale === 'pseudo') return Object.fromEntries(Object.entries(ENGLISH).map(([key, text]) => [key, pseudo(text)])) as unknown as KitLabels;
  return locale.startsWith('de') ? GERMAN : ENGLISH;
}

interface KitConfig {
  locale: string;
  labels: KitLabels;
  /** Called on a 401: usually a redirect to the sign-in. */
  onUnauthenticated: () => void;
  /** Extra headers on every request (a product or project header, for instance). */
  headers: () => Readonly<Record<string, string>>;
}

const config: KitConfig = {
  locale: 'en',
  labels: ENGLISH,
  onUnauthenticated: () => window.location.assign('/auth/login'),
  headers: () => ({}),
};

/** What a product configures; its labels may be partial — the kit's own words fill the rest. */
export type KitOptions = Partial<Omit<KitConfig, 'labels'>> & { readonly labels?: Partial<KitLabels> };

/** Configure the kit once, before the first render. */
export function configureKit(options: KitOptions): void {
  // The kit's own words in the locale (English otherwise), and over them what the product passed:
  // a product that names ten labels still gets the words of the components it did not know about.
  // A call that changes the language starts from that language's words; any other call keeps the
  // words already configured, so two calls with different subsets add up.
  const locale = options.locale ?? config.locale;
  const base = locale !== config.locale ? labelsFor(locale) : config.labels;
  const { labels, ...rest } = options;
  Object.assign(config, rest, { labels: { ...base, ...(labels ?? {}) } });
}

/** The words the kit says, with `{name}` placeholders filled. */
export function label(key: keyof KitLabels, vars?: Readonly<Record<string, string | number>>): string {
  let text = config.labels[key];
  if (vars !== undefined) for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value));
  return text;
}

export const kitLocale = (): string => config.locale;


/** The configuration in force (read by the kit's own modules). */
export const kitConfig = (): Readonly<KitConfig> => config;
