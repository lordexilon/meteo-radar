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

### Fuentes Paraguay y pronóstico hablado

- Open-Meteo: probabilidad horaria de precipitación (intervalo que finaliza a la hora indicada), acumulado estimado, códigos WMO de tormenta y ráfagas. No se inventa un porcentaje de tormenta ni se interpreta la probabilidad de lluvia como tal.
- DMH/DINAC: `https://www.meteorologia.gov.py/emas/data.json`, observaciones de estaciones, seleccionando la más cercana (máximo 30 km y antigüedad de 60 minutos), con hora y distancia explícitas. La precipitación de estación no se convierte en tasa horaria sin conocer su intervalo.
- Avisos CAP: canal RSS registrado por OMM `https://cap-sources.s3.amazonaws.com/py-dmh-es/rss.xml`. Se procesan únicamente mensajes públicos reales, vigencia, actualizaciones/cancelaciones y polígonos/círculos; se muestra fecha de publicación y enlace al portal DMH. Canal no exhaustivo ni garantía de ausencia de alertas; puede presentar demoras. Sin caché offline de avisos.
- El mapa vigente usa imágenes satelitales GOES-19/RealEarth, no un pronóstico futuro. Audio indica la fecha/hora de la imagen seleccionada y si supera 30 minutos. Las estimaciones del modelo no sustituyen avisos oficiales.
- Pruebas puras: `node --test tests/weather-summary.test.mjs`.

La única tarjeta de precipitación distingue la intensidad estimada ahora (mm/h) del acumulado estimado de las 24 horas completas anteriores (mm, hasta la hora indicada). Se consultan dos días previos en Open-Meteo; nunca se suman intervalos futuros. Si faltan muestras, el acumulado no se presenta como cero. El cálculo de riesgo de incendio usa también ese acumulado anterior, no el total previsto para hoy.

El portal oficial https://www.meteorologia.gov.py/avisos/ se consulta directamente para el último aviso de corto plazo; el CAP se conserva como boletín complementario. Se extrae únicamente el texto visible con fecha de emisión, fenómeno, zona y departamentos. El HTML no es un API estable: si cambia su formato o falla la fuente, se informa que no pudo confirmarse el aviso. No se infiere una hora de vencimiento. Las publicaciones de más de seis horas se marcan como anteriores y no disparan notificaciones; el departamento listado no implica alerta puntual en cada localidad. La lectura del portal tiene prioridad en el audio.
