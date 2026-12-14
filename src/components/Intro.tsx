'use client';

import { useEffect, useState } from 'react';
import { INTRO_EVENT, INTRO_KEY, boardLines, type IntroData } from '@/lib/intro';

// Intro de estadio: se encienden los focos, aparece el logo y un marcador con la jornada y la cuenta
// atrás al próximo partido. Dura unos 2 s, se salta tocando la pantalla, sale una vez por sesión y no
// sale si el dispositivo pide menos movimiento. El SSR la pinta ya en el primer fotograma (cubre la carga);
// si el JavaScript tardara, un fallback de CSS la retira solo (ver intro.css).
const MIN_MS = 1800; // tiempo mínimo en pantalla si los datos llegan antes
const MAX_MS = 2800; // tiempo máximo aunque los datos no hayan llegado

export default function Intro() {
  const [closing, setClosing] = useState(false);
  const [gone, setGone] = useState(false);
  const [lines, setLines] = useState<[string, string]>(['QUINIELA 0 - 0', 'LA LIGA ENTRE COLEGAS']);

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

    // performance.now() cuenta desde que empezó la carga, que es cuando la intro ya estaba pintada
    const elapsed = () => performance.now();
    let closeTimer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      setClosing(true);
      setTimeout(() => setGone(true), 450);
    };
    const closeAt = (ms: number) => {
      clearTimeout(closeTimer);
      closeTimer = setTimeout(close, Math.max(0, ms - elapsed()));
    };
    closeAt(MAX_MS);

    const onData = (d: IntroData) => {
      setLines(boardLines(d));
      closeAt(MIN_MS);
    };
    const onEvent = (e: Event) => onData((e as CustomEvent<IntroData>).detail);
    const early = (window as unknown as { __quinielaIntro?: IntroData }).__quinielaIntro;
    if (early) onData(early);
    window.addEventListener(INTRO_EVENT, onEvent);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(closeTimer);
      window.removeEventListener(INTRO_EVENT, onEvent);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  if (gone) return null;
  return (
    <div
      className={`intro${closing ? ' out' : ''}`}
      aria-hidden="true"
      onClick={() => {
        setClosing(true);
        setTimeout(() => setGone(true), 450);
      }}
    >
      <div className="intro-pitch" />
      <div className="intro-lamps">
        <i style={{ ['--d' as string]: '0.15s' }} />
        <i style={{ ['--d' as string]: '0.4s' }} />
        <i style={{ ['--d' as string]: '0.65s' }} />
        <i style={{ ['--d' as string]: '0.9s' }} />
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="intro-logo" src="/logo-quiniela.png" alt="" width={128} height={128} />
      <div className="intro-board">
        <span>{lines[0]}</span>
        <span>{lines[1]}</span>
      </div>
      <span className="intro-skip">Toca para saltar</span>
    </div>
  );
}
