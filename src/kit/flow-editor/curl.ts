// "Paste a cURL command": read a command from API docs into the settings of an HTTP step. What
// looks like a credential is taken out: a flow names a secret, it never holds one.

export interface HttpConfig {
  readonly method?: string | undefined;
  readonly url?: string | undefined;
  readonly query?: Readonly<Record<string, unknown>> | undefined;
  readonly headers?: Readonly<Record<string, string>> | undefined;
  readonly body?: unknown;
  readonly form?: boolean | undefined;
  readonly login?: Readonly<Record<string, string>> | undefined;
  readonly pages?: Readonly<Record<string, unknown>> | undefined;
  readonly accept_status?: readonly number[] | undefined;
  readonly max_bytes?: number | undefined;
  readonly repeat_safe?: boolean | undefined;
}

export interface CurlResult {
  readonly config: HttpConfig;
  /** True when a password or token was left out and a secret has to be named. */
  readonly secretRemoved: boolean;
}

/** The words of a shell command: quotes, `$'…'`, backslashes and line continuations. */
export function shellWords(command: string): readonly string[] {
  const words: string[] = [];
  let word: string | null = null;
  let quote = '';
  const text = command.replace(/\\\r?\n/g, ' ').replace(/\^\r?\n/g, ' ');
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at] as string;
    if (quote !== '') {
      if (char === quote[quote.length - 1]) quote = '';
      else if (char === '\\' && quote !== "'" && at + 1 < text.length) {
        const next = text[(at += 1)] as string;
        const special: Record<string, string> = { n: '\n', t: '\t', r: '\r' };
        word += quote === "$'" ? (special[next] ?? next) : '"\\$`'.includes(next) ? next : `\\${next}`;
      } else word += char;
    } else if (char === '$' && text[at + 1] === "'") {
      quote = "$'";
      word ??= '';
      at += 1;
    } else if (char === "'" || char === '"') {
      quote = char;
      word ??= '';
    } else if (char === '\\' && at + 1 < text.length) word = (word ?? '') + text[(at += 1)];
    else if (/\s/.test(char)) {
      if (word !== null) words.push(word);
      word = null;
    } else word = (word ?? '') + char;
  }
  if (word !== null) words.push(word);
  return words;
}

const VALUE_OPTIONS = new Set(
  '-X --request -H --header -d --data --data-raw --data-binary --data-ascii --data-urlencode --json -u --user --url -A --user-agent -b --cookie -e --referer -o --output -m --max-time --connect-timeout -F --form'.split(
    ' ',
  ),
);
const KEY_HEADER = /^(x-)?(api[-_]?key|auth[-_]?token|access[-_]?token|token)$|^apikey$/i;

export function parseCurl(command: string): CurlResult | null {
  const words = shellWords(command.trim());
  if (words[0] !== 'curl') return null;
  let method = '';
  let url = '';
  let get = false;
  let secretRemoved = false;
  let login: Record<string, string> | undefined;
  const headers: Record<string, string> = {};
  const data: string[] = [];
  let json = false;

  const header = (line: string): void => {
    const colon = line.indexOf(':');
    if (colon < 1) return;
    const name = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (name.toLowerCase() === 'authorization') {
      const [scheme = ''] = value.split(' ');
      if (scheme.toLowerCase() === 'basic') login = { type: 'basic', user: '', using: '' };
      else if (scheme.toLowerCase() === 'bearer') login = { type: 'bearer', using: '' };
      else login = { type: 'header', header: 'authorization', using: '' };
      secretRemoved = true;
    } else if (KEY_HEADER.test(name)) {
      login = { type: 'header', header: name.toLowerCase(), using: '' };
      secretRemoved = true;
    } else if (name.toLowerCase() === 'cookie') secretRemoved = true;
    else headers[name] = value;
  };

  for (let at = 1; at < words.length; at += 1) {
    let option = words[at] as string;
    let value: string | undefined;
    if (option.startsWith('--') && option.includes('=')) {
      value = option.slice(option.indexOf('=') + 1);
      option = option.slice(0, option.indexOf('='));
    } else if (/^-[XHduAbeomF]./.test(option)) {
      value = option.slice(2);
      option = option.slice(0, 2);
    } else if (VALUE_OPTIONS.has(option)) value = words[(at += 1)];
    else if (!option.startsWith('-')) {
      url ||= option;
      continue;
    } else {
      if (option === '-G' || option === '--get') get = true;
      if (option === '-I' || option === '--head') method = 'HEAD';
      continue;
    }
    const given = value ?? '';
    if (option === '-X' || option === '--request') method = given.toUpperCase();
    else if (option === '-H' || option === '--header') header(given);
    else if (option === '--url') url = given;
    else if (option === '-u' || option === '--user') {
      login = { type: 'basic', user: given.split(':')[0] ?? '', using: '' };
      secretRemoved = true;
    } else if (option === '-A' || option === '--user-agent') headers['User-Agent'] = given;
    else if (option === '-b' || option === '--cookie') secretRemoved = true;
    else if (option === '--json') {
      json = true;
      data.push(given);
    } else if (option.startsWith('--data') || option === '-d' || option === '-F' || option === '--form')
      data.push(given);
  }
  if (url === '') return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = `https://${url}`;

  const query: Record<string, string> = {};
  const mark = url.indexOf('?');
  if (mark !== -1) {
    for (const [name, value] of new URLSearchParams(url.slice(mark + 1))) query[name] = value;
    url = url.slice(0, mark);
  }
  let body: unknown;
  let form = false;
  if (data.length > 0 && get) {
    for (const [name, value] of new URLSearchParams(data.join('&'))) query[name] = value;
  } else if (data.length > 0) {
    const contentType = Object.entries(headers).find(([name]) => name.toLowerCase() === 'content-type');
    const raw = data.join('&');
    try {
      body = JSON.parse(raw);
      json = true;
    } catch {
      if (!json && /^[^=&\s]+=[^&]*(&[^=&\s]+=[^&]*)*$/.test(raw)) {
        body = Object.fromEntries(new URLSearchParams(raw));
        form = true;
      } else body = raw;
    }
    if (contentType !== undefined && /json|x-www-form-urlencoded/i.test(contentType[1]))
      delete headers[contentType[0]];
  }
  for (const name of Object.keys(query))
    if (/^(api_?key|key|token|access_token|secret)$/i.test(name)) {
      delete query[name];
      login = { type: 'query', param: name, using: '' };
      secretRemoved = true;
    }

  const chosen = method || (body === undefined ? 'GET' : 'POST');
  return {
    secretRemoved,
    config: {
      method: chosen,
      url,
      ...(Object.keys(query).length > 0 ? { query } : {}),
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
      ...(body === undefined ? {} : { body }),
      ...(form ? { form: true } : {}),
      ...(login === undefined ? {} : { login }),
    },
  };
}
