import { parseDmhPortal } from '../src/services/parseDmhPortal.ts';
// Public sources only. No user coordinates are forwarded to the national feeds.
const PORTAL = 'https://www.meteorologia.gov.py/avisos/';
const STATIONS = 'https://www.meteorologia.gov.py/emas/data.json';
const CAP_FEED = 'https://cap-sources.s3.amazonaws.com/py-dmh-es/rss.xml';
const CAP_LINK = /^https:\/\/cap-sources\.s3\.amazonaws\.com\/py-dmh-es\/\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.xml$/;
async function read(url: string): Promise<string> {
  const r = await fetch(url, { signal: AbortSignal.timeout(7000), redirect: 'error' });
  if (!r.ok) throw new Error('Fuente no disponible');
  const text = await r.text();
  if (text.length > 2_000_000) throw new Error('Respuesta demasiado grande');
  return text;
}
async function cap() {
  const rss = await read(CAP_FEED);
  if (!/<rss\b/.test(rss)) throw new Error('RSS inválido');
  const published = /<lastBuildDate>([^<]+)<\/lastBuildDate>/.exec(rss)?.[1] ?? null;
  // Only recent, fixed-host documents; never follow arbitrary URLs from XML.
  const items = [...rss.matchAll(/<item>([\s\S]*?)<\/item>/g)];
  const recent = items.filter((m) => {
    const stamp = Date.parse(/<pubDate>([^<]+)<\/pubDate>/.exec(m[1])?.[1] ?? '');
    return Number.isFinite(stamp) && stamp >= Date.now() - 7 * 86400000;
  });
  const links = [...new Set(recent.map(m => /<link>([^<]+)<\/link>/.exec(m[1])?.[1] ?? '').filter(x => CAP_LINK.test(x)))].slice(0, 16);
  const docs = await Promise.allSettled(links.map(read));
  return { published, complete: recent.length <= 16 && docs.every(d => d.status === 'fulfilled'),
    documents: docs.flatMap(d => d.status === 'fulfilled' ? [d.value] : []) };
}
export async function GET(): Promise<Response> {
  const [stationResult, alertResult, portalResult] = await Promise.allSettled([
    read(STATIONS).then(s => JSON.parse(s)), cap(), read(PORTAL).then(html=>parseDmhPortal(html))
  ]);
  return Response.json({
    checkedAt: new Date().toISOString(),
    stations: stationResult.status === 'fulfilled' ? stationResult.value : null,
    portal: portalResult.status === 'fulfilled' ? portalResult.value : null,
    cap: alertResult.status === 'fulfilled' ? alertResult.value : null
  }, {headers: {'Cache-Control':'public, max-age=60, s-maxage=180', 'CDN-Cache-Control':'public, s-maxage=180'}});
}
