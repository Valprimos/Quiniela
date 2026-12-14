'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { INTRO_EVENT, introInfo, type IntroData, type IntroInfo, type IntroTeam } from '@/lib/intro';

// Intro de estadio, hecha con las piezas de la propia app: el campo nocturno, las torres de luz del
// easter egg (focos.css), el logo 1 X 2 y un boleto con la jornada y el próximo partido.
// No se quita sola: se queda hasta que la persona toca la pantalla o pulsa Entrar.
// El cierre (clic, sesión y animación de salida) vive en introInitScript, fuera de React,
// para que funcione aunque la app tarde en cargar o falle.
const INFO_AT_MS = 3700; // el boleto despliega los datos cuando termina de marcarse la X

const delay = (s: string) => ({ ['--d' as string]: s }) as CSSProperties;

// Motas de polvo que suben por los conos de luz (posiciones fijas: el SSR y el cliente deben coincidir)
const MOTES: [number, number, number, number][] = [
  // [left %, tamaño px, duración s, retardo s]
  [8, 2, 9, 2.4], [16, 3, 11, 3.6], [24, 2, 8, 4.8], [33, 2, 10, 2.9], [41, 3, 12, 5.5],
  [50, 2, 9, 3.3], [58, 2, 11, 6.1], [67, 3, 10, 2.6], [75, 2, 8, 4.2], [83, 3, 12, 3.9],
  [91, 2, 9, 5.1], [12, 2, 10, 7.2], [46, 2, 13, 1.9], [88, 2, 11, 6.8],
];

function TeamView({ team }: { team: IntroTeam }) {
  return (
    <div className="it">
      {team.crest ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={team.crest} alt="" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
      ) : (
        <span className="it-empty" />
      )}
      <span className="it-name">{team.name}</span>
    </div>
  );
}

export function IntroView({ info, show }: { info: IntroInfo | null; show: boolean }) {
  return (
    <div className="intro" role="dialog" aria-label="Quiniela: bienvenida">
      <div className="intro-field" aria-hidden="true" />
      {/* Las mismas torres de luz de focos.css: cabeza de lámparas y cono */}
      <div className="focos intro-focos" aria-hidden="true">
        <div className="lit" />
        <i style={delay('0.5s')} />
        <i style={delay('0.95s')} />
        <i style={delay('1.4s')} />
        <i style={delay('1.85s')} />
      </div>
      <div className="intro-motes" aria-hidden="true">
        {MOTES.map(([x, s, t, d], i) => (
          <b key={i} style={{ left: `${x}%`, width: s, height: s, animationDuration: `${t}s`, animationDelay: `${d}s` }} />
        ))}
      </div>

      <div className="intro-center">
        <div className="intro-card">
          <div className="intro-head">
            <div className="intro-logo" aria-hidden="true">
              <span className="ic">1</span>
              <span className="ic x">X</span>
              <span className="ic">2</span>
            </div>
            <div className="intro-word">
              Quiniela{info && <span> {info.season}</span>}
            </div>
          </div>

          <div className={`intro-more${info && show ? ' on' : ''}`}>
            <div className="intro-more-in">
              {info && (
                <>
                  <div className="intro-rule" />
                  <div className="intro-j">
                    <span className="jl">Jornada</span>
                    <span className="jn">{info.matchday}</span>
                  </div>
                  {info.live > 0 ? (
                    <div className="intro-live">
                      <i />
                      {info.live === 1 ? '1 partido en juego' : `${info.live} partidos en juego`}
                    </div>
                  ) : (
                    info.next && (
                      <div className="intro-next">
                        <p className="intro-cap">Próximo partido</p>
                        <div className="intro-teams">
                          <TeamView team={info.next.home} />
                          <div className="intro-vs">
                            <b>vs</b>
                            <span>{info.next.kickoff}</span>
                          </div>
                          <TeamView team={info.next.away} />
                        </div>
                        <div className="intro-count">
                          {info.next.parts.length === 0 ? (
                            <span className="cd-now">Ya empieza</span>
                          ) : (
                            info.next.parts.map((p) => (
                              <span className="cd" key={p.u}>
                                <b>{p.n}</b>
                                <i>{p.u}</i>
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    )
                  )}
                </>
              )}
            </div>
          </div>

          <button type="button" className="intro-enter">
            Entrar
          </button>
        </div>
      </div>
      <span className="intro-skip" aria-hidden="true">Toca para saltar</span>
    </div>
  );
}

export default function Intro() {
  const [gone, setGone] = useState(false);
  const [data, setData] = useState<IntroData | null>(null);
  const [show, setShow] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const root = document.documentElement;
    if (root.getAttribute('data-intro') === 'skip') {
      setGone(true);
      return;
    }
    let reveal: ReturnType<typeof setTimeout> | undefined;
    const onData = (d: IntroData) => {
      setData(d);
      // performance.now() cuenta desde que empezó la carga, que es cuando la intro ya estaba pintada
      clearTimeout(reveal);
      reveal = setTimeout(() => setShow(true), Math.max(0, INFO_AT_MS - performance.now()));
    };
    const onEvent = (e: Event) => onData((e as CustomEvent<IntroData>).detail);
    const early = (window as unknown as { __quinielaIntro?: IntroData }).__quinielaIntro;
    if (early) onData(early);
    window.addEventListener(INTRO_EVENT, onEvent);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') (window as unknown as { __introClose?: () => void }).__introClose?.();
    };
    window.addEventListener('keydown', onKey);

    // Una vez al segundo: avanza la cuenta atrás y se desmonta cuando el script de cierre ya la ocultó
    let leaving: ReturnType<typeof setTimeout> | undefined;
    const tick = setInterval(() => {
      if (root.getAttribute('data-intro') === 'skip') setGone(true);
      else if (document.querySelector('.intro.out')) leaving ??= setTimeout(() => setGone(true), 800); // tras el desvanecimiento
      else setNow(Date.now());
    }, 1000);
    return () => {
      clearTimeout(reveal);
      clearTimeout(leaving);
      clearInterval(tick);
      window.removeEventListener(INTRO_EVENT, onEvent);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  if (gone) return null;
  return <IntroView info={data ? introInfo(data, now) : null} show={show} />;
}
