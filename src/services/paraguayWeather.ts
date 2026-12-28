import type { CityLocation } from './weatherApi';
import type { PortalNotice } from './parseDmhPortal';

export const DMH_URL = 'https://www.meteorologia.gov.py/avisos/';
export interface NationalStation {
  name: string; city: string; distanceKm: number; observedAt: string;
  temperature: number | null; humidity: number | null; rain: number | null; windKmh: number | null;
}
export interface NationalAlert {
  id: string; headline: string; description: string; expires: string; sent: string;
  certainty: string; severity: string; onset: string; area: string;
}
export interface NationalWeather {
  checkedAt: string; feedPublished: string | null; station: NationalStation | null;
  alerts: NationalAlert[]; alertsAvailable: boolean; portal: PortalNotice | null;
}
type Measure = { valor?: number | null; unidad_medida?: string };
type StationRecord = { metadatos?: { nombre?: string; ciudad?: string; estado?: string; latitud?: number; longitud?: number }; ultima_observacion?: {
  fecha?: { utc?: string }; temperatura_aire?: Measure; humedad_relativa?: Measure; precipitacion?: Measure; velocidad_viento?: Measure;
}};
interface NationalPayload {
  checkedAt: string;
  portal?: PortalNotice | null;
  stations: { estaciones?: Record<string, StationRecord> } | null;
  cap: { published: string | null; complete: boolean; documents: string[] } | null;
}
export function isParaguay(city: CityLocation): boolean {
  return city.countryCode?.toUpperCase() === 'PY' || city.country.toLowerCase().includes('paraguay');
}
export function distanceKm(a: number,b: number,c: number,d: number) {
  const rad = Math.PI / 180, x = Math.sin((c-a)*rad/2)**2 + Math.cos(a*rad)*Math.cos(c*rad)*Math.sin((d-b)*rad/2)**2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1,x)));
}
function measured(m?: Measure): number | null {
  return typeof m?.valor === 'number' && Number.isFinite(m.valor) ? m.valor : null;
}
export function selectStation(records: Record<string, StationRecord>, city: CityLocation, now = Date.now()): NationalStation | null {
  const candidates: NationalStation[] = [];
  for (const {metadatos:m, ultima_observacion:o} of Object.values(records)) {
    if (m?.estado !== 'activo' || typeof m.latitud !== 'number' || typeof m.longitud !== 'number' || !o?.fecha?.utc) continue;
    const t = Date.parse(o.fecha.utc), distance = distanceKm(city.latitude, city.longitude,m.latitud,m.longitud);
    if (!Number.isFinite(t) || t > now+300000 || now-t > 60*60000 || !Number.isFinite(distance) || distance>30) continue;
    const wind = measured(o.velocidad_viento);
    candidates.push({name:m.nombre ?? 'Estación DMH',city:m.ciudad ?? '',distanceKm:distance,observedAt:o.fecha.utc,
      temperature:measured(o.temperatura_aire),humidity:measured(o.humedad_relativa),rain:measured(o.precipitacion),
      windKmh:wind===null?null:o.velocidad_viento?.unidad_medida==='m/s'?Math.round(wind*3.6):o.velocidad_viento?.unidad_medida==='km/h'?wind:null});
  }
  return candidates.sort((a,b)=>a.distanceKm-b.distanceKm)[0] ?? null;
}
export function pointInPolygon(lat:number,lon:number, polygon:string): boolean {
  const points=polygon.trim().split(/\s+/).map(p=>p.split(',').map(Number));
  if(points.length<4 || points.some(p=>p.length!==2 || !p.every(Number.isFinite))) return false;
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [y,x]=points[i], [yj,xj]=points[j];
    if((y>lat)!==(yj>lat) && lon<(xj-x)*(lat-y)/(yj-y)+x) inside=!inside;
  }
  return inside;
}
export function parseNationalAlerts(documents:string[],city:CityLocation,now=Date.now()): NationalAlert[] {
  const ns='urn:oasis:names:tc:emergency:cap:1.2';
  const get=(el:Element,tag:string)=>el.getElementsByTagNameNS(ns,tag)[0]?.textContent?.trim() ?? '';
  const parsed=documents.map(xml=>new DOMParser().parseFromString(xml,'application/xml').documentElement)
    .filter(el=>el.localName==='alert'&&el.namespaceURI===ns&&get(el,'status')==='Actual'&&get(el,'scope')==='Public'&&get(el,'sender')==='pronosticos@meteorologia.gov.py');
  const superseded=new Set(parsed.filter(el=>['Update','Cancel'].includes(get(el,'msgType')))
    .flatMap(el=>get(el,'references').split(/\s+/).map(ref=>ref.split(',')[1]).filter(Boolean)));
  const alerts:NationalAlert[]=[];
  for(const el of parsed){
    const id=get(el,'identifier'),sent=get(el,'sent');
    if(!id||superseded.has(id)||!['Alert','Update'].includes(get(el,'msgType'))||!Number.isFinite(Date.parse(sent))||Date.parse(sent)>now+300000) continue;
    for(const info of Array.from(el.getElementsByTagNameNS(ns,'info'))){
      const expires=get(info,'expires'),onset=get(info,'onset')||get(info,'effective')||sent;
      if(!Number.isFinite(Date.parse(expires))||Date.parse(expires)<=now||!Number.isFinite(Date.parse(onset)))continue;
      const area=Array.from(info.getElementsByTagNameNS(ns,'area')).find(a=>
        Array.from(a.getElementsByTagNameNS(ns,'polygon')).some(p=>pointInPolygon(city.latitude,city.longitude,p.textContent??'')) ||
        Array.from(a.getElementsByTagNameNS(ns,'circle')).some(c=>{const [center,radius]=c.textContent?.trim().split(/\s+/)??[];const [lat,lon]=(center??'').split(',').map(Number);return Number.isFinite(Number(radius))&&distanceKm(city.latitude,city.longitude,lat,lon)<=Number(radius);}));
      if(!area)continue;
      alerts.push({id,headline:get(info,'headline')||get(info,'event'),description:get(info,'description'),expires,sent,onset,area:get(area,'areaDesc'),certainty:get(info,'certainty'),severity:get(info,'severity')});
    }
  }
  return alerts.sort((a,b)=>Date.parse(b.sent)-Date.parse(a.sent));
}
export async function fetchNationalWeather(city:CityLocation,signal:AbortSignal):Promise<NationalWeather> {
  const response=await fetch('/api/paraguay',{signal,cache:'no-cache'});
  if(!response.ok)throw new Error('DMH no disponible');
  const data:NationalPayload=await response.json();
  const now=Date.now(), checked=Date.parse(data.checkedAt);
  if(!Number.isFinite(checked)||now-checked>10*60000||checked>now+300000)throw new Error('Datos nacionales desactualizados');
  return {checkedAt:data.checkedAt,portal:data.portal??null,feedPublished:data.cap?.published??null,
    station:selectStation(data.stations?.estaciones??{},city,now),
    alerts:data.cap?parseNationalAlerts(data.cap.documents,city,now):[],
    alertsAvailable:!!data.cap?.complete};
}
export function localDateTime(value:string, timezone='America/Asuncion'):string{
  const n=Date.parse(value);
  return Number.isFinite(n)?new Intl.DateTimeFormat('es-PY',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:timezone}).format(n):'hora no disponible';
}

// The listed departments may include directional qualifications; never infer
// that a specific municipality is affected solely from a department name.
export function portalCoverage(notice:PortalNotice,city:CityLocation):'listed'|'not-listed'|'unknown'{
  const normalize=(s:string)=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/\bpte\.?\s+hayes\b/g,'presidente hayes').replace(/[^a-z0-9]+/g,' ').trim();
  const dept=normalize(city.admin1??'');
  if(!dept)return 'unknown';
  const list=normalize(notice.departments);
  return (' '+list+' ').includes(' '+dept+' ')?'listed':'not-listed';
}
// The portal does not provide explicit expiry. Label as a recent publication,
// not a guarantee of active validity. Older notices remain visible as history.
export function portalRecent(notice:PortalNotice,now=Date.now()):boolean{
  const age=now-Date.parse(notice.issuedAt);
  return Number.isFinite(age)&&age>=-300000&&age<=6*3600000;
}
