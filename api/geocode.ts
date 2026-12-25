export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const name = (searchParams.get('name') ?? '').trim();

  if (name.length < 2 || name.length > 80) {
    return Response.json(
      { results: [] },
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      },
    );
  }

  const normalized = name.toLowerCase();
  const upstreamUrl =
    `https://geocoding-api.open-meteo.com/v1/search` +
    `?name=${encodeURIComponent(normalized)}&count=5&language=es`;

  try {
    const upstream = await fetch(upstreamUrl, {
      headers: { Accept: 'application/json' },
    });

    if (!upstream.ok) {
      return Response.json(
        { error: `Geocoding API respondió con HTTP ${upstream.status}.` },
        { status: upstream.status },
      );
    }

    const body = await upstream.text();

    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control':
          'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
        'CDN-Cache-Control':
          'public, s-maxage=86400, stale-while-revalidate=604800',
      },
    });
  } catch {
    return Response.json(
      { error: 'Error de red consultando Open-Meteo Geocoding.' },
      { status: 502 },
    );
  }
}
