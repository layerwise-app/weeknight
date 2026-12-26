import { describe, expect, it, vi } from 'vitest';
import { parseRecipe } from '~/kitchen/recipe';
import { importRecipe, ImportError, isPublicAddress, plainText, readPage } from '~/server/import-url';

const page = (data: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head><body>Private body text</body></html>`;
const good = { '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage' }, { '@type': ['Recipe'], name: 'Bean stew', image: 'https://x.com/a.jpg', recipeYield: ['4', '4 servings'], publisher: { name: 'The Bean Post' }, recipeIngredient: ['2 cans (15 oz each) white beans', '1 &frac12; cups broth'], recipeInstructions: [{ '@type': 'HowToSection', itemListElement: [{ '@type': 'HowToStep', text: '<p>Simmer for 20&nbsp;minutes.</p>' }] }] }] };
const html = (body: string, init: ResponseInit = {}) => new Response(body, { headers: { 'content-type': 'text/html' }, ...init });
const to = (location: string) => new Response(null, { status: 302, headers: { location } });
const resolve = async (host: string) => (host.includes('inside') ? ['10.0.0.5'] : host.includes('mixed') ? ['93.184.215.14', '127.0.0.1'] : ['93.184.215.14']);
const run = (url: string, f: (u: string) => Response | Promise<Response> = () => html(page(good))) => {
  const fetch = vi.fn((u: unknown) => Promise.resolve(f(String(u))));
  return { fetch, result: importRecipe(url, { fetch: fetch as never, resolve }) };
};

describe('importing from the web', () => {
  it('reads what the site publishes for search engines, and names the source', async () => {
    const got = await run('https://beans.com/stew#top').result;
    expect(got).toMatchObject({ name: 'The Bean Post', url: 'https://beans.com/stew' });
    const r = parseRecipe(got.text);
    expect(r).toMatchObject({ title: 'Bean stew', servings: 4, source: { name: 'The Bean Post', url: 'https://beans.com/stew' }, photo: null, problems: [] });
    expect(r.ingredients.map((i) => i.known)).toEqual(['white beans', 'chicken broth']);
    expect(r.steps[0]).toMatchObject({ minutes: 20 });
    expect(got.text).not.toMatch(/a\.jpg|Private body/);
  });

  it.each([
    'http://beans.com/', 'ftp://beans.com/', 'file:///etc/passwd', 'javascript:alert(1)', 'not a url',
    'https://localhost/', 'https://printer/', 'https://router.local/', 'https://db.internal/', 'https://127.0.0.1/', 'https://127.1/', 'https://2130706433/', 'https://0x7f.1/',
    'https://10.1.2.3/', 'https://172.20.0.1/', 'https://192.168.1.1/', 'https://169.254.169.254/latest/meta-data', 'https://100.64.0.1/', 'https://0.0.0.0/',
    'https://[::1]/', 'https://[fd00::1]/', 'https://[fe80::1]/', 'https://[::ffff:127.0.0.1]/', 'https://[2002:7f00:1::]/',
    'https://inside.beans.com/', 'https://mixed.beans.com/', 'https://beans.com:8443/', 'https://me:pw@beans.com/', 'https://localhost./'
  ])('refuses %s without opening it', async (url) => {
    const { fetch, result } = run(url);
    await expect(result).rejects.toThrow(ImportError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(['https://127.0.0.1/', 'https://inside.beans.com/', 'http://beans.com/', 'https://[::1]/', '//localhost/'])('refuses a redirect to %s', async (target) => {
    const { fetch, result } = run('https://beans.com/', () => to(target));
    await expect(result).rejects.toThrow(ImportError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('follows 3 redirects and not 4', async () => {
    const hop = (max: number) => (u: string) => {
      const n = Number(new URL(u).pathname.slice(1) || 0);
      return n < max ? to(`/${n + 1}`) : html(page(good));
    };
    await expect(run('https://beans.com/0', hop(3)).result).resolves.toMatchObject({ url: 'https://beans.com/3' });
    await expect(run('https://beans.com/0', hop(4)).result).rejects.toThrow(/more than 3 times/);
  });

  it('refuses pages over 2 MB, said or unsaid', async () => {
    await expect(run('https://beans.com/', () => html('x', { headers: { 'content-type': 'text/html', 'content-length': '3000000' } })).result).rejects.toThrow(/larger than 2 MB/);
    let sent = 0;
    const endless = new ReadableStream({ pull: (c) => void ((sent += 65536), c.enqueue(new Uint8Array(65536))) });
    await expect(run('https://beans.com/', () => html(endless as never)).result).rejects.toThrow(/larger than 2 MB/);
    expect(sent).toBeLessThan(2.5 * 1024 * 1024);
  });

  it('gives up after 8 seconds', async () => {
    vi.useFakeTimers();
    const { result } = run('https://beans.com/', () => new Promise<Response>(() => {}));
    const check = expect(result).rejects.toThrow(/longer than 8 seconds/);
    await vi.advanceTimersByTimeAsync(8001);
    await check;
    vi.useRealTimers();
  });

  it('says so when there’s nothing to read', () => {
    expect(() => readPage('<html><h1>Soup</h1></html>', 'https://a.com/')).toThrow(/no recipe data/);
    expect(() => readPage(page({ '@type': 'Recipe', name: 'Empty' }), 'https://a.com/')).toThrow(/doesn’t publish/);
    expect(() => readPage('<script type="application/ld+json">{bad</script>', 'https://a.com/')).toThrow(ImportError);
  });
});

describe('scripts', () => {
  it.each([
    ['Mix <script>alert(1)</script>well', 'Mix well'],
    ['<img src=x onerror=alert(1)>Mix', 'Mix'],
    ['&lt;script&gt;alert(1)&lt;/script&gt;Mix', 'Mix'],
    ['&amp;lt;script&amp;gt;alert(1)&amp;lt;/script&amp;gt;Mix', 'Mix'],
    ['Mix<style>*{}</style> <b>well</b>', 'Mix well'],
    ['Mix <script>never closed', 'Mix'],
    ['Mix\u202e\u0000 well', 'Mix well'],
    ['Heat to 200 < 250 degrees', 'Heat to 200 < 250 degrees']
  ])('%s', (dirty, clean) => expect(plainText(dirty)).toBe(clean));
  it('are gone from an imported recipe', () => {
    const { text } = readPage(page({ '@type': 'Recipe', name: '<script>1</script>Stew', recipeIngredient: ['1 <iframe src=//e></iframe>onion'], recipeInstructions: 'Boil.<script>alert(1)</script>' }).replace(/<\/script>(?!<\/head>)/g, '<\\/script>'), 'https://a.com/');
    expect(text).not.toMatch(/<|script|iframe|alert/);
    expect(text).toMatch(/^Stew\n/);
  });
});

it('knows public addresses', () => {
  for (const ip of ['8.8.8.8', '93.184.215.14', '2606:4700::1111']) expect(isPublicAddress(ip)).toBe(true);
  for (const ip of ['8.8.8', '', 'fc00::1', '64:ff9b::7f00:1', '2001:db8::1', '224.0.0.1']) expect(isPublicAddress(ip)).toBe(false);
});
