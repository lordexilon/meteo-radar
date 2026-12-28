// Parse only the visible, labeled notice in the official DMH portal.
// The page is public HTML, not a documented API: on layout change fail closed.
// Never return page markup, scripts, links or unvalidated timestamps.
export interface PortalNotice {
  issuedAt: string;
  headline: string;
  description: string;
  coverage: string;
  departments: string;
}
function plainText(html:string):string {
  return html.replace(/<[^>]*>/g,' ').replace(/&#(x[0-9a-f]+|\d+);/gi,(_,n:string)=>{
    const code=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);
    return code>=32&&code<=0x10ffff?String.fromCodePoint(code):' ';
  }).replace(/&(?:nbsp|amp|quot|apos|lt|gt);/gi,entity=>({
    '&nbsp;':' ','&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>'
  })[entity.toLowerCase()]??' ').replace(/\s+/g,' ').trim();
}
export function parseDmhPortal(html:string,now=Date.now()):PortalNotice|null{
  const visible=html.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
  // Restrict to the article, excluding navigation/footer and page metadata.
  const article=/<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(visible)?.[1];
  if(!article)return null;
  const headline=plainText(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i.exec(article)?.[1]??'').replace(/^Fen[oó]meno esperado:\s*/i,'');
  const paragraphs=[...article.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m=>plainText(m[1]));
  const field=(re:RegExp)=>paragraphs.find(p=>re.test(p))?.replace(re,'').trim()??'';
  const date=field(/^Fecha:\s*/i), time=field(/^Hora de emisi[oó]n:\s*/i);
  const coverage=field(/^Zona de cobertura:\s*/i), departments=field(/^Departamentos afectados:\s*/i);
  const d=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date),t=/^(\d{2}):(\d{2}):(\d{2})(?:\s+H\.O\.P\.?)?$/i.exec(time);
  if(!headline||!d||!t||!coverage||!departments)return null;
  const issuedAt=`${d[3]}-${d[2]}-${d[1]}T${t[1]}:${t[2]}:${t[3]}-03:00`;
  const timestamp=Date.parse(issuedAt);
  if(!Number.isFinite(timestamp)||timestamp>now+300000||Number(t[1])>23||Number(t[2])>59||Number(t[3])>59||new Date(Date.UTC(Number(d[3]),Number(d[2])-1,Number(d[1]))).toISOString().slice(0,10)!==`${d[3]}-${d[2]}-${d[1]}`)return null;
  const description=paragraphs.filter(p=>p&&!/^(Fecha|Hora de emisi[oó]n|Zona de cobertura|Departamentos afectados):/i.test(p)).join(' ');
  if(!description||[headline,description,coverage,departments].some(s=>s.length>2500))return null;
  return {issuedAt,headline,description,coverage,departments};
}
