'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fetchJson, load, peek } from '@/lib/clientCache';
import { useBodyScrollLock } from '@/lib/useBodyScrollLock';
import type { Trophy } from '@/lib/trophies';
import TrophyCabinet from './TrophyCabinet';

type TrophiesDTO = { trophies: Record<string, Trophy[]> };

// Las copas de todos los jugadores de la pandilla (una sola petición, en caché unos segundos)
export function useTrophies(meId: string, version: number): Record<string, Trophy[]> | null {
  const key = `trophies:${meId}`;
  const [data, setData] = useState<Record<string, Trophy[]> | null>(() => peek<TrophiesDTO>(key)?.trophies ?? null);
  useEffect(() => {
    let alive = true;
    load(key, () => fetchJson<TrophiesDTO>('/api/trophies'), { ttl: 60_000, tag: version })
      .then((j) => alive && setData(j.trophies))
      .catch(() => {}); // sin datos no se enseña la vitrina: unas telarañas falsas serían injustas
    return () => {
      alive = false;
    };
  }, [key, version]);
  return data;
}

type Who = { playerId: string; name: string; avatar: number | null; meId: string; version: number };

// La vitrina, en una ventana propia que se abre con el botón (y se cierra con ×, Escape o tocando fuera)
export function TrophyModal({ playerId, name, avatar, meId, version, onClose }: Who & { onClose: () => void }) {
  useBodyScrollLock();
  const trophies = useTrophies(meId, version);
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeBtn.current?.focus();
    // En fase de captura y cortando el evento: si la vitrina se abrió desde un perfil, Escape solo cierra la vitrina
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [onClose]);

  return createPortal(
    <div className="vtm-backdrop" onClick={onClose}>
      <style>{CSS}</style>
      <div className="vtm" role="dialog" aria-modal="true" aria-label={`Vitrina de ${name}`} onClick={(e) => e.stopPropagation()}>
        <button ref={closeBtn} type="button" className="vtm-close" aria-label="Cerrar la vitrina" onClick={onClose}>
          ×
        </button>
        {trophies ? (
          <TrophyCabinet trophies={trophies[playerId] ?? []} name={name} id={playerId} avatar={avatar} />
        ) : (
          <p className="vtm-loading">Abriendo la vitrina…</p>
        )}
      </div>
    </div>,
    document.body
  );
}

// Botón "Vitrina de tal": abre la vitrina de ese jugador
export default function TrophyButton({ mine = false, ...who }: Who & { mine?: boolean }) {
  const [open, setOpen] = useState(false);
  const trophies = useTrophies(who.meId, who.version);
  const n = trophies ? (trophies[who.playerId]?.length ?? 0) : null;
  const sub = n === null ? 'Cargando…' : n === 0 ? 'Vacía, de momento' : `${n} ${n === 1 ? 'copa' : 'copas'}`;

  return (
    <>
      <style>{CSS}</style>
      <button type="button" className="vtb" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="vtb-cup" src="/copa.png" alt="" width={20} height={42} />
        <span className="vtb-txt">
          <b>{mine ? 'Tu vitrina' : `Vitrina de ${who.name}`}</b>
          <small>{sub}</small>
        </span>
        <span className="vtb-chev" aria-hidden="true">
          ›
        </span>
      </button>
      {open && <TrophyModal {...who} onClose={() => setOpen(false)} />}
    </>
  );
}

const CSS = `
.vtb {
  display: flex; align-items: center; gap: 12px; width: 100%; padding: 9px 14px 9px 12px; margin: 0;
  color: #f6e7bf; text-align: left; font: inherit; cursor: pointer; border-radius: 12px;
  border: 1px solid #b88a2e;
  background: linear-gradient(180deg, rgba(0,0,0,.28), rgba(0,0,0,.58)), url(/vitrina/madera.jpg) center / 256px;
  box-shadow: inset 0 1px 0 rgba(255,232,170,.35), inset 0 0 0 1px rgba(0,0,0,.35), 0 4px 12px rgba(0,0,0,.35);
  transition: filter .15s ease, transform .1s ease;
}
.vtb:hover { filter: brightness(1.12); }
.vtb:active { transform: translateY(1px); }
.vtb:focus-visible { outline: 2px solid var(--foco, #ffd23f); outline-offset: 2px; }
.vtb-cup { flex: none; height: 42px; width: auto; filter: drop-shadow(0 2px 3px rgba(0,0,0,.55)); }
.vtb-txt { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; min-width: 0; }
.vtb-txt b { font-family: var(--font-display, inherit); font-size: 21px; font-weight: 700; line-height: 1.05; letter-spacing: .02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vtb-txt small { color: #dcc589; font-size: 13px; }
.vtb-chev { margin-left: auto; font-size: 28px; line-height: 1; color: #ecc65f; }

.vtm-backdrop { position: fixed; inset: 0; z-index: 70; display: grid; place-items: center; padding: 14px; overflow-y: auto; background: rgba(2,6,8,.84); animation: vtm-fade .2s ease; }
.vtm { position: relative; width: min(440px, 100%); max-height: calc(100dvh - 28px); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; border-radius: 10px; animation: vtm-pop .32s cubic-bezier(.2,.9,.3,1.08); }
.vtm::-webkit-scrollbar { display: none; }
.vtm .vt-wrap { margin: 0; }
.vtm-close {
  position: absolute; top: 8px; right: 8px; z-index: 5; width: 34px; height: 34px; border-radius: 50%; cursor: pointer;
  background: rgba(10,16,20,.78); border: 1px solid rgba(255,225,160,.55); color: #f6e7bf; font-size: 22px; line-height: 1;
}
.vtm-close:hover { background: rgba(30,36,40,.9); }
.vtm-loading { margin: 0; padding: 60px 0; text-align: center; color: #dcc589; }
@keyframes vtm-fade { from { opacity: 0; } }
@keyframes vtm-pop { from { opacity: 0; transform: translateY(14px) scale(.95); } }
@media (prefers-reduced-motion: reduce) { .vtm-backdrop, .vtm { animation: none; } .vtb { transition: none; } }
`;
