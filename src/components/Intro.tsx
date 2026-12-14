'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { EMPTY_INFO, INTRO_EVENT, INTRO_KEY, introInfo, type IntroData, type IntroInfo } from '@/lib/intro';

// Intro de estadio, hecha con las piezas de la propia app: el campo nocturno, las torres de luz del
// easter egg (focos.css), el logo 1 X 2 y la jornada con el número grande de la cabecera.
// Se pinta desde el primer fotograma (el SSR la incluye), dura unos 5 s y se salta tocando la pantalla.
// Sale una vez por sesión y no sale si el dispositivo pide menos movimiento.
// Sin JavaScript, un fallback de CSS la retira sola (ver intro.css).
const MIN_MS = 5000; // tiempo mínimo en pantalla aunque los datos lleguen antes
const MAX_MS = 6500; // tiempo máximo aunque los datos no hayan llegado
const FADE_MS = 650;

const delay = (s: string) => ({ ['--d' as string]: s }) as CSSProperties;

export function IntroView({ info, closing, onSkip }: { info: IntroInfo; closing?: boolean; onSkip?: () => void }) {
  return (
    <div className={`intro${closing ? ' out' : ''}`} aria-hidden="true" onClick={onSkip}>
      <div className="intro-field" />
      {/* Las mismas torres de luz de focos.css: cabeza de lámparas y cono */}
      <div className="focos intro-focos">
        <div className="lit" />
        <i style={delay('0.5s')} />
        <i style={delay('0.95s')} />
        <i style={delay('1.4s')} />
        <i style={delay('1.85s')} />
      </div>
      <div className="intro-center">
        <div className="intro-logo">
          <span className="ic">1</span>
          <span className="ic x">X</span>
          <span className="ic">2</span>
        </div>
        <div className="intro-word">
          Quiniela{info.season && <span> {info.season}</span>}
        </div>
        <div className="intro-info">
          {info.num && (
            <div className="intro-j">
              <span className="jl">{info.label}</span>
              <span className="jn">{info.num}</span>
            </div>
          )}
          {info.sub && <p>{info.sub}</p>}
        </div>
      </div>
      <span className="intro-skip">Toca para saltar</span>
    </div>
  );
}

export default function Intro() {
  const [closing, setClosing] = useState(false);
  const [gone, setGone] = useState(false);
  const [info, setInfo] = useState<IntroInfo>(EMPTY_INFO);
  // El cierre vive dentro del efecto (comparte el temporizador); el toque lo llama desde aquí
  const skip = useRef<() => void>(() => {});

  useEffect(() => {
    if (document.documentElement.getAttribute('data-intro') === 'skip') {
      setGone(true);
      return;
    }
    try {
      sessionStorage.setItem(INTRO_KEY, '1');
    } catch {
      /* modo privado: la intro saldrá otra vez en la próxima carga */
    }

    let closeTimer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      setClosing(true);
      setTimeout(() => setGone(true), FADE_MS);
    };
    // performance.now() cuenta desde que empezó la carga, que es cuando la intro ya estaba pintada
    const closeAt = (ms: number) => {
      clearTimeout(closeTimer);
      closeTimer = setTimeout(close, Math.max(0, ms - performance.now()));
    };
    closeAt(MAX_MS);

    const onData = (d: IntroData) => {
      setInfo(introInfo(d));
      closeAt(MIN_MS);
    };
    const onEvent = (e: Event) => onData((e as CustomEvent<IntroData>).detail);
    const early = (window as unknown as { __quinielaIntro?: IntroData }).__quinielaIntro;
    if (early) onData(early);
    window.addEventListener(INTRO_EVENT, onEvent);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    skip.current = close;
    return () => {
      clearTimeout(closeTimer);
      window.removeEventListener(INTRO_EVENT, onEvent);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  if (gone) return null;
  return <IntroView info={info} closing={closing} onSkip={() => skip.current()} />;
}
