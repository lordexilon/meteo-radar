import test from 'node:test';
import assert from 'node:assert/strict';
import { rainOutlook, spokenRainOutlook } from '../src/services/rainSummary.ts';
import { selectStation, pointInPolygon } from '../src/services/paraguayWeather.ts';
const city={latitude:-25.32,longitude:-57.55};
const now=Date.parse('2026-12-28T01:00:00Z');
const station=(lat,time,rain)=>({metadatos:{estado:'activo',nombre:'Test',ciudad:'Central',latitud:lat,longitud:-57.55},ultima_observacion:{fecha:{utc:time},precipitacion:{valor:rain},velocidad_viento:{valor:5,unidad_medida:'m/s'}}});
test('nearest recent station, rejects stale and distant readings; preserves missing rain',()=>{
 const records={old:station(-25.32,'2026-12-27T01:00:00Z',1),far:station(-26,'2026-12-28T00:55:00Z',3),near:station(-25.34,'2026-12-28T00:50:00Z',null)};
 const r=selectStation(records,city,now);
 assert.equal(r.rain,null);assert.equal(r.windKmh,18);assert.ok(r.distanceKm<3);
 assert.equal(selectStation({old:records.old,far:records.far},city,now),null);
});
test('CAP polygon only matches location inside',()=>{
 assert.equal(pointInPolygon(-25.32,-57.55,'-26,-58 -25,-58 -25,-57 -26,-57 -26,-58'),true);
 assert.equal(pointInPolygon(-24,-57.55,'-26,-58 -25,-58 -25,-57 -26,-57 -26,-58'),false);
});
test('forecast excludes elapsed hour, respects missing probability, reports storm without invented percentage',()=>{
 const forecast={current:{time:'2026-12-27T22:15'},hourly48h:[
 {time:'2026-12-27T22:00',precipitationProbability:99,precipitationMm:20,weatherCode:95,windGusts:80},
 {time:'2026-12-27T23:00',precipitationProbability:75,precipitationMm:3,weatherCode:95,windGusts:50},
 {time:'2026-12-28T00:00',precipitationProbability:null,precipitationMm:0,weatherCode:null,windGusts:null}]};
 const result=rainOutlook(forecast);
 assert.equal(result.peak.precipitationProbability,75);assert.equal(result.strongest.precipitationMm,3);
 assert.match(spokenRainOutlook(forecast),/75 por ciento/);assert.match(spokenRainOutlook(forecast),/No hay un porcentaje específico de tormentas/);
 assert.doesNotMatch(spokenRainOutlook(forecast),/99 por ciento/);
 assert.match(spokenRainOutlook({...forecast,hourly48h:[forecast.hourly48h[2]]}),/No hay datos de probabilidad/);
});

import { accumulatedPast24Hours } from '../src/services/precipitationHistory.ts';
test('24h accumulation excludes future prediction; zero now does not erase yesterday rain',()=>{
 const start=Date.parse('2026-12-26T20:00:00Z');
 const times=Array.from({length:30},(_,i)=>new Date(start+i*3600000).toISOString().slice(0,16));
 const amounts=times.map((_,i)=>i===4?38:i>=27?100:0);
 const result=accumulatedPast24Hours(times,amounts,'2026-12-27T22:30');
 assert.deepEqual(result,{amount:38,through:'2026-12-27T22:00'});
 amounts[12]=null;
 assert.equal(accumulatedPast24Hours(times,amounts,'2026-12-27T22:30'),null);
 assert.equal(accumulatedPast24Hours(times.slice(5),amounts.slice(5),'2026-12-27T22:30'),null);
});

import { parseDmhPortal } from '../src/services/parseDmhPortal.ts';
import { portalCoverage, portalRecent } from '../src/services/paraguayWeather.ts';
test('portal parser reads visible notice, ignores comments, and does not invent validity',()=>{
 const html='<meta name="twitter:title" content="old"><article class="content"><h3>Fenómeno esperado: Tormentas</h3><!-- <p>Fecha: 25/12/2026</p> --><p><strong>Fecha:</strong> 27/12/2026</p><p><strong>Hora de emisión:</strong> 20:00:31 H.O.P.</p><p>Lluvia intensa.</p><p><strong>Zona de cobertura:</strong> Norte y este.</p><p><strong>Departamentos afectados:</strong> Concepción, Este de San Pedro, Pte. Hayes.</p></article>';
 const current=Date.parse('2026-12-28T01:40:00Z');
 const notice=parseDmhPortal(html,current);
 assert.equal(notice.issuedAt,'2026-12-27T20:00:31-03:00');assert.equal(notice.headline,'Tormentas');assert.equal(notice.description,'Lluvia intensa.');
 assert.equal(portalCoverage(notice,{admin1:'Presidente Hayes'}),'listed');
 assert.equal(portalCoverage(notice,{admin1:'Central'}),'not-listed');
 assert.equal(portalCoverage(notice,{}),'unknown');
 assert.equal(portalRecent(notice,current),true);
 assert.equal(portalRecent(notice,current+10*3600000),false);
 assert.equal(parseDmhPortal(html.replace('27/12/2026','31/02/2026'),current),null);
 assert.equal(parseDmhPortal(html.replace('Departamentos afectados:','Zonas:'),current),null);
});
