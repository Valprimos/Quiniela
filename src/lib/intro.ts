export const INTRO_KEY = 'quiniela-intro';

// Se ejecuta antes de pintar (layout.tsx) y no depende de React:
//  - si la intro ya se vio en esta sesión, o el dispositivo pide menos movimiento, se oculta desde el primer fotograma;
//  - cualquier toque sobre la intro la cierra (aunque la app aún no haya cargado), y window.__introClose() hace lo mismo.
// La intro no se quita sola: la cierra la persona. Con este script nunca puede quedarse tapando la app.
export const introInitScript = `(function(){var K='${INTRO_KEY}',d=document.documentElement;try{if(sessionStorage.getItem(K)==='1'||matchMedia('(prefers-reduced-motion: reduce)').matches)d.setAttribute('data-intro','skip')}catch(e){}window.__introClose=function(){var el=document.querySelector('.intro');if(!el||d.getAttribute('data-intro')==='skip')return;el.classList.add('out');try{sessionStorage.setItem(K,'1')}catch(e){}setTimeout(function(){d.setAttribute('data-intro','skip')},650)};document.addEventListener('click',function(e){var t=e.target;if(t&&t.closest&&t.closest('.intro'))window.__introClose()},true)})();`;

export const INTRO_EVENT = 'quiniela:intro-data';

export type IntroTeam = { name: string; crest: string | null };

// Lo que la app le cuenta a la intro cuando tiene los datos de la jornada
export type IntroData = {
  season: number;
  matchday: number;
  live: number;
  next: { at: number; home: IntroTeam; away: IntroTeam } | null;
};

export type CountdownPart = { n: string; u: string };

// Lo que la intro enseña dentro del boleto
export type IntroInfo = {
  season: string;
  matchday: string;
  live: number;
  next: { home: IntroTeam; away: IntroTeam; kickoff: string; parts: CountdownPart[] } | null;
};

const pad = (n: number) => String(n).padStart(2, '0');

export function introInfo(d: IntroData, now = Date.now()): IntroInfo {
  let next: IntroInfo['next'] = null;
  if (d.next) {
    const secs = Math.max(0, Math.floor((d.next.at - now) / 1000));
    const days = Math.floor(secs / 86400);
    const h = Math.floor((secs % 86400) / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    const parts: CountdownPart[] =
      secs === 0
        ? []
        : days > 0
          ? [{ n: String(days), u: 'd' }, { n: String(h), u: 'h' }, { n: pad(m), u: 'min' }]
          : h > 0
            ? [{ n: pad(h), u: 'h' }, { n: pad(m), u: 'min' }, { n: pad(s), u: 's' }]
            : [{ n: pad(m), u: 'min' }, { n: pad(s), u: 's' }];
    const kickoff = new Date(d.next.at)
      .toLocaleString('es-ES', { weekday: 'short', hour: '2-digit', minute: '2-digit' })
      .replace(',', '');
    next = { home: d.next.home, away: d.next.away, kickoff, parts };
  }
  return {
    season: `${String(d.season).slice(2)}/${String(d.season + 1).slice(2)}`,
    matchday: String(d.matchday),
    live: d.live,
    next,
  };
}
