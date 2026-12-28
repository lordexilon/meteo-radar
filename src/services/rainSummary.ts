import type { WeatherForecastData } from './weatherApi';
export function rainOutlook(forecast:WeatherForecastData) {
  // Hourly precipitation is for the hour ending at each timestamp.
  const hours=forecast.hourly48h.filter(p=>p.time>forecast.current.time).slice(0,6);
  const probabilities=hours.filter(p=>typeof p.precipitationProbability==='number' && Number.isFinite(p.precipitationProbability));
  const peak=probabilities.reduce<(typeof hours)[number]|null>((a,b)=>!a||(b.precipitationProbability??-1)>(a.precipitationProbability??-1)?b:a,null);
  const amounts=hours.filter(p=>Number.isFinite(p.precipitationMm)&&p.precipitationMm>0);
  const strongest=amounts.reduce<(typeof hours)[number]|null>((a,b)=>!a||b.precipitationMm>a.precipitationMm?b:a,null);
  const storm=hours.find(p=>p.weatherCode!==null&&p.weatherCode>=95&&p.weatherCode<=99);
  const wind=hours.map(p=>p.windGusts).filter((p):p is number=>typeof p==='number'&&Number.isFinite(p));
  return {peak,strongest,storm,wind:wind.length?Math.max(...wind):null,stormDataAvailable:hours.some(p=>typeof p.weatherCode==='number')};
}
export function spokenRainOutlook(forecast:WeatherForecastData):string {
  const {peak,strongest,storm,wind,stormDataAvailable}=rainOutlook(forecast);
  const time=(p:{time:string})=>p.time.slice(0,10)===forecast.current.time.slice(0,10)?p.time.slice(11,16):p.time.slice(11,16)+' de mañana';
  const pieces=[peak?'En las próximas seis horas, la mayor probabilidad de lluvia es del '+peak.precipitationProbability+' por ciento, en la hora que termina a las '+time(peak)+'.':'No hay datos de probabilidad de lluvia para las próximas horas.'];
  if(strongest)pieces.push('Mayor acumulado previsto: '+strongest.precipitationMm.toFixed(1)+' milímetros en la hora que termina a las '+time(strongest)+'.');
  if(storm)pieces.push('El modelo indica posibles tormentas eléctricas hacia las '+time(storm)+'. No hay un porcentaje específico de tormentas disponible.');
  else if(stormDataAvailable)pieces.push('El modelo no indica tormentas en ese período. Esto no descarta una tormenta local.');
  else pieces.push('Pronóstico de tormentas no disponible.');
  if(wind!==null)pieces.push('Ráfagas previstas de hasta '+Math.round(wind)+' kilómetros por hora.');
  return pieces.join(' ');
}
