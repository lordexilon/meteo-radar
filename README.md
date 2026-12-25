# MeteoRadar

Aplicación web de meteorología, tendencias horarias de 48 horas y radar de precipitación animado, construida con **React, Vite, TypeScript y Tailwind CSS**, 100% basada en servicios open source y APIs públicas sin API key.

## Funcionalidades
- **Condiciones actuales**: temperatura (°C), humedad (%), viento (km/h) y precipitación actual (mm) desde [Open-Meteo](https://open-meteo.com/).
- **Buscador de ciudades con autocompletado**: geocodificación en español mediante Open-Meteo Geocoding API; al seleccionar una ciudad actualiza métricas, gráfico y centra el mapa (`map.setView`).
- **Radar de lluvia animado**: mapa interactivo con Leaflet + capa de precipitación (`past` y `nowcast`) de [RainViewer](https://www.rainviewer.com/), controles de Play/Pause, slider de línea de tiempo y hora local del frame.
- **Tendencias de 48 horas**: gráfico combinado de Recharts (`ComposedChart`) con línea de temperatura (°C) y barras de probabilidad de lluvia (%).
- **Ubicación inicial**: Fernando de la Mora / Asunción, Paraguay (`-25.32, -57.55`).

## Desarrollo local

```bash
npm install
npm run dev
```

## Compilación de producción

```bash
npm run build
```

## Despliegue en Vercel

1. Importa este repositorio en [vercel.com/new](https://vercel.com/new).
2. Vercel detecta **Vite** automáticamente (`npm run build` → `dist`).
3. *(Opcional)* Si deseas usar el mapa base `CARTO dark_all` (desde agosto de 2026 CARTO requiere una API key gratuita de `carto.com/basemaps/apikey`), define la variable de entorno `VITE_CARTO_API_KEY` en Vercel. Sin esa variable, la aplicación utiliza OpenStreetMap en modo oscuro sin necesidad de API key.
