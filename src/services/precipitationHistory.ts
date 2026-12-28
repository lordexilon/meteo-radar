// Open-Meteo hourly precipitation is the sum of the preceding hour.
// Use only the 24 complete hourly intervals ending at or before currentTime.
export function accumulatedPast24Hours(
  times: string[], amounts: (number | null)[] | undefined, currentTime: string,
): {amount: number; through: string} | null {
  if (!amounts || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(currentTime)) return null;
  const completed = times.map((time,i)=>({time,value:amounts[i]}))
    .filter(p=>p.time<=currentTime).slice(-24);
  if(completed.length!==24) return null;
  // Compare wall-clock hourly labels. If an interval is missing/duplicated
  // (including a local-time transition), report unavailable rather than undercounting.
  const expectedEnd=currentTime.slice(0,13)+':00';
  if(completed.at(-1)?.time!==expectedEnd) return null;
  let sum=0, previous=0;
  for(const p of completed){
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:00$/.test(p.time))return null;
    const t=Date.parse(p.time+'Z');
    if(!Number.isFinite(t)||(previous!==0&&t-previous!==3600000)||typeof p.value!=='number'||!Number.isFinite(p.value)||p.value<0)return null;
    previous=t;sum+=p.value;
  }
  return {amount:Math.round(sum*10)/10,through:expectedEnd};
}
