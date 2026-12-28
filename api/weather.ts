export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const rawLat = Number(searchParams.get('lat'));
  const rawLon = Number(searchParams.get('lon'));

  if (
    !Number.isFinite(rawLat) ||
    !Number.isFinite(rawLon) ||
    rawLat < -90 ||
    rawLat > 90 ||
    rawLon < -180 ||
    rawLon > 180
  ) {
    return Response.json(
      { error: 'Parámetros lat/lon inválidos.' },
      { status: 400 },
    );
  }

  // Round to 2 decimal places (~1.1 km) to maximize shared CDN cache hit ratio
  const lat = rawLat.toFixed(2);
  const lon = rawLon.toFixed(2);

  const upstreamUrl =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(lat)}` +
    `&longitude=${encodeURIComponent(lon)}` +
    `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,precipitation,weather_code,uv_index,shortwave_radiation,vapour_pressure_deficit,soil_moisture_0_to_1cm` +
    `&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_gusts_10m` +
    `&daily=precipitation_sum,uv_index_max,sunshine_duration` +
    `&timezone=auto&past_days=2&forecast_days=3`;

  try {
    const upstream = await fetch(upstreamUrl, {
      headers: { Accept: 'application/json' },
    });

    if (!upstream.ok) {
      return Response.json(
        { error: `Open-Meteo respondió con HTTP ${upstream.status}.` },
        { status: upstream.status },
      );
    }

    const body = await upstream.text();
    const isManualRefresh = searchParams.get('refresh') === '1';

    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': isManualRefresh
          ? 'no-store'
          : 'public, max-age=120, s-maxage=300, stale-while-revalidate=600',
        'CDN-Cache-Control': isManualRefresh
          ? 'no-store'
          : 'public, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch {
    return Response.json(
      { error: 'Error de red consultando Open-Meteo.' },
      { status: 502 },
    );
  }
}
