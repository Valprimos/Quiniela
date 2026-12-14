export const INTRO_KEY = 'quiniela-intro';

// Se ejecuta antes de pintar (layout.tsx): si la intro ya se vio en esta sesión, o el dispositivo
// pide menos movimiento, se oculta desde el primer fotograma y no hay parpadeo.
export const introInitScript = `(function(){try{var d=document.documentElement;if(sessionStorage.getItem('${INTRO_KEY}')==='1'||matchMedia('(prefers-reduced-motion: reduce)').matches)d.setAttribute('data-intro','skip')}catch(e){}})();`;

export const INTRO_EVENT = 'quiniela:intro-data';

// Lo que la app le cuenta a la intro cuando tiene los datos de la jornada
export type IntroData = { season: number; matchday: number; next: number | null; live: number };

// Lo que la intro enseña bajo el logo
export type IntroInfo = { label: string; num: string; sub: string; season: string };

export const EMPTY_INFO: IntroInfo = { label: '', num: '', sub: '', season: '' };

export function introInfo(d: IntroData, now = Date.now()): IntroInfo {
  let sub = '';
  if (d.live > 0) {
    sub = d.live === 1 ? '1 partido en juego' : `${d.live} partidos en juego`;
  } else if (d.next != null) {
    const mins = Math.max(0, Math.floor((d.next - now) / 60000));
    const days = Math.floor(mins / 1440);
    const hours = Math.floor((mins % 1440) / 60);
    const when = days > 0 ? `${days} d ${hours} h` : hours > 0 ? `${hours} h ${mins % 60} min` : mins > 0 ? `${mins} min` : 'menos de 1 min';
    sub = `Próximo partido en ${when}`;
  }
  return {
    label: 'Jornada',
    num: String(d.matchday),
    sub,
    season: `${String(d.season).slice(2)}/${String(d.season + 1).slice(2)}`,
  };
}
