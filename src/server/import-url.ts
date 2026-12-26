import { config } from '~/weeknight.config';

// Reads a recipe from a web page: only the schema.org data the site publishes
// for search engines, never its photos, and never an address inside a network.

export class ImportError extends Error {}

type Resolver = (host: string) => Promise<string[]>;
export type ImportOptions = { fetch?: typeof fetch; resolve?: Resolver };

function v4(address: string): boolean {
  const p = address.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b, c] = p as [number, number, number, number];
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

/** True only for addresses on the public internet. */
export function isPublicAddress(address: string): boolean {
  const ip = address.toLowerCase().replace(/^\[|\]$/g, '').split('%')[0]!;
  if (/^[\d.]+$/.test(ip)) return v4(ip);
  if (!ip.includes(':')) return false;
  // Only 2000::/3 is handed out for the public internet. Tunnels that carry
  // another address inside (6to4, Teredo) and documentation ranges stay out.
  const first = parseInt(ip.split(':')[0] || '0', 16);
  const second = parseInt(ip.split(':')[1] || '0', 16);
  if (first < 0x2000 || first > 0x3fff || first === 0x2002) return false;
  return !(first === 0x2001 && (second < 0x200 || second === 0xdb8)) && first !== 0x3fff;
}

/** Asks a public resolver, because Workers can't look names up themselves. */
const publicDns: Resolver = async (host) => {
  const all = await Promise.all(
    ['A', 'AAAA'].map(async (type) => {
      const r = await fetch(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,
        { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(3000) }
      );
      if (!r.ok) throw new Error('DNS lookup failed');
      const body = (await r.json()) as { Answer?: { type: number; data: string }[] };
      return (body.Answer ?? []).filter((a) => a.type === 1 || a.type === 28).map((a) => a.data);
    })
  );
  return all.flat();
};

async function checkAddress(input: string, resolve: Resolver): Promise<URL> {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new ImportError('That isn’t a web address. It should start with https://');
  }
  if (url.protocol !== 'https:') throw new ImportError('Only addresses that start with https:// work.');
  if (url.username || url.password || (url.port && url.port !== '443'))
    throw new ImportError('That address has a sign-in or a port in it, so we don’t open it.');
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const refused = new ImportError('That address isn’t on the public web, so we don’t open it.');
  if (/^[\d.]+$/.test(host) || host.startsWith('[')) {
    if (!isPublicAddress(host)) throw refused;
    return url;
  }
  if (!host.includes('.') || /(^|\.)(localhost|local|internal|intranet|lan|home|corp|private|test|invalid|example|onion|arpa)$/.test(host))
    throw refused;
  let addresses: string[];
  try {
    addresses = await resolve(host);
  } catch {
    throw new ImportError('We couldn’t look that address up. Try again, or paste the recipe as text.');
  }
  if (!addresses.length) throw new ImportError('We couldn’t find that site.');
  if (!addresses.every(isPublicAddress)) throw refused;
  return url;
}

async function readLimited(response: Response, max: number): Promise<string> {
  const tooBig = () => new ImportError(`That page is larger than ${max / 1024 / 1024} MB. Paste the recipe as text instead.`);
  if (Number(response.headers.get('content-length') ?? 0) > max) {
    await response.body?.cancel();
    throw tooBig();
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw tooBig();
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾', deg: '°', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', eacute: 'é', egrave: 'è', ntilde: 'ñ', ccedil: 'ç' };

/** Plain text only: scripts, styles, tags, and control characters all go. */
export function plainText(value: unknown, max = 2000): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  let t = String(value).slice(0, max * 4);
  const decode = (s: string) =>
    s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]\w{1,10}));/gi, (all, d, h, n) => {
      const code = d ? +d : h ? parseInt(h, 16) : 0;
      if (n) return ENTITIES[n.toLowerCase()] ?? all;
      return code > 31 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
    });
  // Twice, because sites often escape tags inside their data.
  for (let i = 0; i < 2; i++) {
    t = t
      .replace(/<(script|style|iframe|object|svg|template|noscript)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, ' ')
      .replace(/<\/?[a-z!][^>]*(?:>|$)/gi, ' ');
    t = decode(t);
  }
  return t
    .replace(/<(script|style|iframe|object|svg|template|noscript)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, ' ')
    .replace(/<\/?[a-z!][^>]*(?:>|$)/gi, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

type Json = Record<string, unknown>;
const isRecipe = (n: Json) => [n['@type']].flat().some((t) => typeof t === 'string' && /(^|\/)Recipe$/.test(t));

function findRecipe(html: string): Json | null {
  const scripts = html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script\s*>/gi);
  for (const m of scripts) {
    let data: unknown;
    try {
      data = JSON.parse(m[1]!.trim().replace(/^\/\*.*?\*\/|<!--|-->/g, ''));
    } catch {
      continue;
    }
    const queue: unknown[] = [data];
    for (let i = 0; i < queue.length && i < 2000; i++) {
      const n = queue[i];
      if (Array.isArray(n)) queue.push(...n);
      else if (n && typeof n === 'object') {
        if (isRecipe(n as Json)) return n as Json;
        queue.push(...Object.values(n).filter((v) => v && typeof v === 'object'));
      }
    }
  }
  return null;
}

function steps(value: unknown, depth = 0): string[] {
  if (depth > 4 || !value) return [];
  if (typeof value === 'string')
    return value
      .split(/\r?\n|<\/(?:p|li|div)>|<br\s*\/?>/i)
      .map((s) => plainText(s))
      .filter(Boolean);
  if (Array.isArray(value)) return value.flatMap((v) => steps(v, depth + 1));
  const n = value as Json;
  if (n.itemListElement) return steps(n.itemListElement, depth + 1);
  return [plainText(n.text) || plainText(n.name)].filter(Boolean);
}

export type Imported = { text: string; name: string; url: string };

export function readPage(html: string, url: string): Imported {
  const data = findRecipe(html);
  if (!data)
    throw new ImportError('That page has no recipe data for search engines, so there’s nothing we can read. Paste the recipe as text instead.');
  const host = new URL(url).hostname.replace(/^www\./, '');
  const who = [data.publisher, data.author].flat().find((p): p is Json => Boolean(p) && typeof p === 'object');
  const name = plainText(who?.name, 80).replace(/https?:\S*/g, '').trim() || host;
  const yields = [data.recipeYield].flat().map((y) => plainText(y, 60)).find((y) => /\d/.test(y));
  const line = (s: string) => s.replace(/^[[\]{}#]+\s*/, '');
  const ingredients = [data.recipeIngredient ?? data.ingredients].flat().map((i) => line(plainText(i, 300))).filter(Boolean).slice(0, 80);
  const method = steps(data.recipeInstructions).map(line).filter(Boolean).slice(0, 60);
  if (!ingredients.length && !method.length)
    throw new ImportError('That page names a recipe but doesn’t publish its ingredients or steps. Paste the recipe as text instead.');
  const n = yields ? /\d+/.exec(yields)![0] : null;
  const text = [
    line(plainText(data.name, 140)) || 'Untitled recipe',
    n ? `Serves: ${n}` : null,
    `Source: ${name}, ${url}`,
    '',
    'Ingredients',
    ...ingredients,
    '',
    'Steps',
    ...method
  ]
    .filter((l) => l !== null)
    .join('\n');
  return { text: text.slice(0, config.limits.recipeText), name, url };
}

export async function importRecipe(address: string, o: ImportOptions = {}): Promise<Imported> {
  const get = o.fetch ?? fetch;
  const resolve = o.resolve ?? publicDns;
  const { importMs, importBytes, importRedirects } = config.limits;
  const abort = new AbortController();
  const slow = new ImportError(`That site took longer than ${importMs / 1000} seconds. Paste the recipe as text instead.`);
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      abort.abort();
      reject(slow);
    }, importMs);
  });
  const work = async () => {
    let url = await checkAddress(address.trim(), resolve);
    for (let hop = 0; ; hop++) {
      let r: Response;
      try {
        r = await get(url.href, {
          redirect: 'manual',
          signal: abort.signal,
          headers: { accept: 'text/html,application/xhtml+xml', 'user-agent': 'Mozilla/5.0 (compatible; recipe-import/1.0)' }
        });
      } catch {
        throw abort.signal.aborted ? slow : new ImportError('We couldn’t reach that site.');
      }
      if (r.status >= 300 && r.status < 400) {
        const to = r.headers.get('location');
        await r.body?.cancel();
        if (!to) throw new ImportError('That page sends visitors nowhere.');
        if (hop >= importRedirects) throw new ImportError(`That address redirects more than ${importRedirects} times.`);
        // Every hop is checked again: a public page can point at a private one.
        url = await checkAddress(new URL(to, url).href, resolve);
        continue;
      }
      if (!r.ok) {
        await r.body?.cancel();
        throw new ImportError(r.status === 404 ? 'There’s no page at that address.' : `That site said no (${r.status}). Paste the recipe as text instead.`);
      }
      if (!/html/i.test(r.headers.get('content-type') ?? 'text/html')) {
        await r.body?.cancel();
        throw new ImportError('That address isn’t a web page.');
      }
      url.hash = '';
      return readPage(await readLimited(r, importBytes), url.href);
    }
  };
  const job = work();
  job.catch(() => {});
  try {
    return await Promise.race([job, late]);
  } finally {
    clearTimeout(timer!);
  }
}
