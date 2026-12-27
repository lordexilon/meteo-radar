const ALLOWED_PRODUCTS = new Set([
  'G19-ABI-FD-BAND13-GRAD',
  'G19-ABI-FD-fire-temperature-awips',
  'globalir',
]);

const DEFAULT_PRODUCT = 'G19-ABI-FD-BAND13-GRAD';
const MAX_FRAMES = 13; // ~2 hours at 10-minute cadence for GOES-19 (matches RainViewer window)
const REALEARTH_HOST = 'https://realearth.ssec.wisc.edu';

function parseRealEarthTimestamp(raw: string): {
  time: number;
  datePart: string;
  timePart: string;
} | null {
  const match = /^(\d{4})(\d{2})(\d{2})\.(\d{2})(\d{2})(\d{2})$/.exec(raw);
  if (!match) return null;

  const [, y, m, d, hh, mm, ss] = match;
  const unixMs = Date.UTC(
    Number(y),
    Number(m) - 1,
    Number(d),
    Number(hh),
    Number(mm),
    Number(ss),
  );
  if (!Number.isFinite(unixMs)) return null;

  return {
    time: Math.floor(unixMs / 1000),
    datePart: `${y}${m}${d}`,
    timePart: `${hh}${mm}${ss}`,
  };
}

export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const isManualRefresh = searchParams.get('refresh') === '1';
  const requestedProduct = searchParams.get('product') ?? DEFAULT_PRODUCT;
  const product = ALLOWED_PRODUCTS.has(requestedProduct)
    ? requestedProduct
    : DEFAULT_PRODUCT;

  const upstreamUrl = `${REALEARTH_HOST}/api/times?products=${encodeURIComponent(product)}`;

  try {
    const upstream = await fetch(upstreamUrl, {
      headers: { Accept: 'application/json' },
    });

    if (!upstream.ok) {
      return Response.json(
        { error: `SSEC RealEarth respondió con HTTP ${upstream.status}.` },
        { status: upstream.status },
      );
    }

    const payload = (await upstream.json()) as Record<string, string[]>;
    const rawTimes = Array.isArray(payload?.[product]) ? payload[product] : [];
    const recentRaw = rawTimes.slice(-MAX_FRAMES);

    const frames = recentRaw
      .map(parseRealEarthTimestamp)
      .filter((frame): frame is NonNullable<typeof frame> => frame !== null);

    if (frames.length === 0) {
      return Response.json(
        { error: 'SSEC RealEarth no devolvió frames satelitales disponibles.' },
        { status: 502 },
      );
    }

    return Response.json(
      {
        product,
        host: REALEARTH_HOST,
        generated: Math.floor(Date.now() / 1000),
        frames,
      },
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': isManualRefresh
            ? 'no-store'
            : 'public, max-age=60, s-maxage=180, stale-while-revalidate=300',
          'CDN-Cache-Control': isManualRefresh
            ? 'no-store'
            : 'public, s-maxage=180, stale-while-revalidate=300',
        },
      },
    );
  } catch {
    return Response.json(
      { error: 'Error de red consultando satélite GOES-19 (SSEC RealEarth).' },
      { status: 502 },
    );
  }
}
