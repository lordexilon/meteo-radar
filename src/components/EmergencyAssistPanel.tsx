import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Flame,
  Info,
  MessageCircle,
  Phone,
  ShieldAlert,
  Waves,
} from 'lucide-react';
import { useCallback, useState } from 'react';
import type { CityLocation } from '../services/weatherApi';

export interface EmergencyAssistPanelProps {
  location: CityLocation;
}

interface EmergencyPhoneItem {
  number: string;
  telHref: string;
  agency: string;
  detail: string;
  tone: 'rose' | 'sky' | 'amber' | 'indigo' | 'emerald';
  whatsappHref?: string;
  whatsappLabel?: string;
}

interface OfficialChannelItem {
  name: string;
  subtitle: string;
  url: string;
  badge: string;
}

const PARAGUAY_EMERGENCY_NUMBERS: EmergencyPhoneItem[] = [
  {
    number: '132',
    telHref: 'tel:132',
    agency: 'Bomberos Voluntarios (CBVP)',
    detail: 'Solo llamada · Rescates, árboles caídos, incendios',
    tone: 'rose',
  },
  {
    number: '911',
    telHref: 'tel:911',
    agency: 'Policía Nacional',
    detail: 'Solo llamada · Emergencias generales y coordinación',
    tone: 'sky',
  },
  {
    number: '141',
    telHref: 'tel:021141',
    agency: 'SEME · Ambulancias 24 h',
    detail: 'Solo llamada · Urgencias médicas (celular: 021-141)',
    tone: 'indigo',
  },
  {
    number: '160',
    telHref: 'tel:160',
    agency: 'ANDE · Electricidad (op. 1)',
    detail: 'Cables caídos (llamar) o cortes de luz por WhatsApp LUZ',
    tone: 'amber',
    whatsappHref: 'https://wa.me/595962160160',
    whatsappLabel: 'WhatsApp 0962 160 160',
  },
  {
    number: '162',
    telHref: 'tel:021162',
    agency: 'ESSAP · Agua potable',
    detail: 'Falta de agua o caños rotos (021-162 o WhatsApp)',
    tone: 'emerald',
    whatsappHref: 'https://wa.me/595972377801',
    whatsappLabel: 'WhatsApp 0972 377 801',
  },
  {
    number: '0986 111 001',
    telHref: 'tel:+595986111001',
    agency: 'SEN · Emergencia Nacional',
    detail: 'Atención 24 h · Asistencia humanitaria por temporales',
    tone: 'sky',
  },
];

const PARAGUAY_OFFICIAL_CHANNELS: OfficialChannelItem[] = [
  {
    name: 'Avisos Oficiales DMH / DINAC',
    subtitle: 'Alertas meteorológicas vigentes por departamento',
    url: 'https://www.meteorologia.gov.py/avisos/',
    badge: 'Oficial',
  },
  {
    name: 'Canal de WhatsApp DMH',
    subtitle: 'Difusión oficial de boletines y avisos de tormenta',
    url: 'https://whatsapp.com/channel/0029ValMUnsLtOjJLasAuV3a',
    badge: 'WhatsApp',
  },
  {
    name: 'SAT-SEN · Alerta Temprana',
    subtitle: 'Avisos oficiales SEN por app y SMS departamental',
    url: 'https://www.satsen.com.py/',
    badge: 'SEN',
  },
  {
    name: 'DMH en X (@DMH_paraguay)',
    subtitle: 'Actualizaciones rápidas y avisos en tiempo real',
    url: 'https://twitter.com/DMH_paraguay',
    badge: 'X',
  },
  {
    name: 'Nivel de Ríos · DMH',
    subtitle: 'Monitoreo diario del río Paraguay y afluentes',
    url: 'https://www.meteorologia.gov.py/nivel-rio/indexconvencional.php',
    badge: 'Ríos',
  },
  {
    name: 'INFONA · Fuego y Denuncias',
    subtitle: 'Focos de calor oficiales y reportes de quemas',
    url: 'https://infona.gov.py/portal-de-manejo-integral-del-fuego/',
    badge: 'Fuego',
  },
];

const PHONE_TONE_CLASSES: Record<EmergencyPhoneItem['tone'], string> = {
  rose: 'border-rose-500/30 bg-rose-950/25 hover:border-rose-400/50 hover:bg-rose-950/40',
  sky: 'border-sky-500/25 bg-sky-950/20 hover:border-sky-400/45 hover:bg-sky-950/35',
  amber:
    'border-amber-500/30 bg-amber-950/20 hover:border-amber-400/50 hover:bg-amber-950/35',
  indigo:
    'border-indigo-500/25 bg-indigo-950/20 hover:border-indigo-400/45 hover:bg-indigo-950/35',
  emerald:
    'border-emerald-500/30 bg-emerald-950/20 hover:border-emerald-400/50 hover:bg-emerald-950/35',
};

const PHONE_NUMBER_CLASSES: Record<EmergencyPhoneItem['tone'], string> = {
  rose: 'text-rose-300',
  sky: 'text-sky-300',
  amber: 'text-amber-300',
  indigo: 'text-indigo-300',
  emerald: 'text-emerald-300',
};

export function EmergencyAssistPanel({ location }: EmergencyAssistPanelProps) {
  const [copiedCoords, setCopiedCoords] = useState(false);

  const isParaguay =
    location.countryCode?.toUpperCase() === 'PY' ||
    location.country.toLowerCase().includes('paraguay');

  const handleCopyLocation = useCallback(async () => {
    const lat = location.latitude.toFixed(4);
    const lon = location.longitude.toFixed(4);
    const region = [location.admin1, location.country]
      .filter(Boolean)
      .join(', ');
    const text = `Ubicación de referencia: ${location.name}${region ? ` (${region})` : ''} · Coordenadas: ${lat}, ${lon} · Mapa: https://maps.google.com/?q=${lat},${lon}`;

    try {
      await navigator.clipboard.writeText(text);
      setCopiedCoords(true);
      window.setTimeout(() => setCopiedCoords(false), 2600);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }, [location]);

  return (
    <section
      id="official-emergency-panel"
      aria-label="Canales oficiales y ayuda en emergencias"
      className="rounded-2xl border border-slate-800/80 bg-slate-900/70 p-4 shadow-xl shadow-slate-950/45 sm:p-5"
    >
      {/* Header + Copy Location Quick Tool */}
      <div className="flex flex-col justify-between gap-3 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-400 ring-1 ring-amber-500/25">
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100 sm:text-base">
              Canales Oficiales y Ayuda en Emergencias
            </h2>
            <p className="text-xs text-slate-400">
              {isParaguay
                ? 'Accesos independientes a organismos del Estado en Paraguay y líneas directas de auxilio'
                : 'Herramienta auxiliar de referencia · Verifica los canales oficiales locales de tu país'}
            </p>
          </div>
        </div>

        <button
          type="button"
          id="copy-emergency-location-btn"
          onClick={() => void handleCopyLocation()}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-950/80 px-3.5 py-2.5 text-xs font-semibold text-slate-100 transition-colors hover:border-sky-500/50 hover:bg-slate-800 hover:text-sky-300"
          title="Copiar ciudad y coordenadas para compartir con operadores o familiares"
        >
          {copiedCoords ? (
            <>
              <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span className="text-emerald-300">Ubicación copiada</span>
            </>
          ) : (
            <>
              <Copy className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <span>Copiar coordenadas</span>
            </>
          )}
        </button>
        <span className="sr-only" aria-live="polite">
          {copiedCoords ? 'Coordenadas de ubicación copiadas al portapapeles.' : ''}
        </span>
      </div>

      {/* Explicit Realistic Disclaimer */}
      <div
        role="note"
        className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-950/20 px-3.5 py-3 text-xs leading-relaxed text-amber-100"
      >
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
          aria-hidden="true"
        />
        <p>
          <strong className="font-semibold text-amber-200">
            Herramienta auxiliar de referencia:
          </strong>{' '}
          los datos climáticos, UV y riesgo de incendio provienen de modelos
          numéricos (Open-Meteo) e imágenes satelitales GOES-19, sujetos a
          variación. Esta aplicación{' '}
          <strong className="font-semibold text-white">
            no reemplaza alertas oficiales ni avisa automáticamente a las
            autoridades
          </strong>
          . Ante cualquier peligro real, comuníquese directamente con los
          organismos de emergencia o un medio local de ayuda.
        </p>
      </div>

      {isParaguay ? (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Direct 1-tap emergency phone numbers */}
          <div className="space-y-2.5 lg:col-span-5">
            <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-200 uppercase">
              <Phone className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
              <span>Líneas directas · Paraguay (tocar para llamar)</span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
              {PARAGUAY_EMERGENCY_NUMBERS.map((item) => (
                <div
                  key={item.number}
                  className={`flex flex-col gap-2 rounded-xl border px-4 py-3 transition-colors ${PHONE_TONE_CLASSES[item.tone]}`}
                >
                  <a
                    href={item.telHref}
                    aria-label={`Llamar al ${item.number}, ${item.agency}: ${item.detail}`}
                    className="flex min-h-[44px] items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-100">
                        {item.agency}
                      </div>
                      <div className="a11y-sublabel text-xs text-slate-300">
                        {item.detail}
                      </div>
                    </div>
                    <span
                      className={`font-mono-nums shrink-0 text-base font-bold ${PHONE_NUMBER_CLASSES[item.tone]}`}
                    >
                      {item.number}
                    </span>
                  </a>

                  {item.whatsappHref && item.whatsappLabel && (
                    <a
                      href={item.whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Abrir WhatsApp oficial de ${item.agency}: ${item.whatsappLabel}`}
                      className="inline-flex min-h-[38px] w-fit items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 transition-colors hover:border-emerald-400/60 hover:bg-emerald-500/20"
                    >
                      <MessageCircle
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{item.whatsappLabel}</span>
                      <ExternalLink
                        className="h-3 w-3 shrink-0 opacity-80"
                        aria-hidden="true"
                      />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Independent Official State Channels + How to request help */}
          <div className="flex flex-col justify-between gap-4 lg:col-span-7">
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-200 uppercase">
                <Waves
                  className="h-3.5 w-3.5 text-sky-400"
                  aria-hidden="true"
                />
                <span>Canales oficiales independientes</span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {PARAGUAY_OFFICIAL_CHANNELS.map((channel) => (
                  <a
                    key={channel.url}
                    href={channel.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex min-h-[56px] items-start justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-950/65 px-3.5 py-3 transition-colors hover:border-sky-500/40 hover:bg-slate-800/70"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-100 group-hover:text-sky-300">
                          {channel.name}
                        </span>
                        <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-medium text-slate-200">
                          {channel.badge}
                        </span>
                      </div>
                      <p className="a11y-sublabel mt-1 text-xs text-slate-300">
                        {channel.subtitle}
                      </p>
                    </div>
                    <ExternalLink
                      className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-sky-400"
                      aria-hidden="true"
                    />
                  </a>
                ))}
              </div>
            </div>

            {/* Practical guide: how to ask for help */}
            <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 px-4 py-3.5 text-xs text-slate-200">
              <div className="mb-2 flex items-center gap-1.5 font-semibold text-slate-100">
                <Info className="h-4 w-4 text-sky-400" aria-hidden="true" />
                <span>Cómo solicitar ayuda de forma efectiva</span>
              </div>
              <ul className="space-y-1.5 text-xs leading-relaxed text-slate-300">
                <li>
                  • Indicá{' '}
                  <span className="font-medium text-slate-100">
                    calle, transversales y barrio/ciudad
                  </span>{' '}
                  (o usá <em>Copiar coordenadas</em> para compartir tu punto de
                  referencia).
                </li>
                <li>
                  • Especificá el{' '}
                  <span className="font-medium text-slate-100">
                    tipo de peligro actual
                  </span>
                  : personas atrapadas, agua en aumento, cables energizados
                  caídos o foco de incendio.
                </li>
                <li>
                  • Mantené la línea libre tras el reporte por si el operador
                  necesita confirmar ubicación o acceso.
                </li>
              </ul>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-800/80 bg-slate-950/60 p-4 text-xs text-slate-300 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Flame
              className="mt-0.5 h-4 w-4 shrink-0 text-sky-400"
              aria-hidden="true"
            />
            <p className="leading-relaxed">
              Estás consultando{' '}
              <strong className="text-slate-100">
                {location.name}, {location.country}
              </strong>
              . Los números de emergencia y alertas oficiales varían según el
              país (habitualmente <strong className="text-slate-100">911</strong>{' '}
              en América o <strong className="text-slate-100">112</strong> en
              Europa). Usá el botón <em>Copiar coordenadas</em> para compartir
              tu ubicación con autoridades o familiares si necesitás ayuda.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
