export const INTRO_KEY = 'quiniela-intro';

// Se ejecuta antes de pintar (layout.tsx): si la intro ya se vio en esta sesión, o el dispositivo
// pide menos movimiento, se oculta desde el primer fotograma y no hay parpadeo.
export const introInitScript = `(function(){try{var d=document.documentElement;if(sessionStorage.getItem('${INTRO_KEY}')==='1'||matchMedia('(prefers-reduced-motion: reduce)').matches)d.setAttribute('data-intro','skip')}catch(e){}})();`;

export type IntroData = { matchday: number; next: number | null; live: number };

export const INTRO_EVENT = 'quiniela:intro-data';

// Texto del marcador a partir de los datos de la app
export function boardLines(d: IntroData, now = Date.now()): [string, string] {
  const top = `JORNADA ${d.matchday}`;
  if (d.live > 0) return [top, d.live === 1 ? '1 PARTIDO EN JUEGO' : `${d.live} PARTIDOS EN JUEGO`];
  if (d.next == null) return [top, 'SIN PARTIDOS PRÓXIMOS'];
  const mins = Math.max(0, Math.floor((d.next - now) / 60000));
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const rest = mins % 60;
  const when = days > 0 ? `${days} D ${hours} H` : hours > 0 ? `${hours} H ${rest} MIN` : `${rest} MIN`;
  return [top, `PRÓXIMO PARTIDO EN ${when}`];
}
