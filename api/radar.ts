export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const isManualRefresh = searchParams.get('refresh') === '1';

  try {
    const upstream = await fetch(
      'https://api.rainviewer.com/public/weather-maps.json',
      { headers: { Accept: 'application/json' } },
    );

    if (!upstream.ok) {
      return Response.json(
        { error: `RainViewer respondió con HTTP ${upstream.status}.` },
        { status: upstream.status },
      );
    }

    const body = await upstream.text();

    return new Response(body, {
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
    });
  } catch {
    return Response.json(
      { error: 'Error de red consultando RainViewer.' },
      { status: 502 },
    );
  }
}
