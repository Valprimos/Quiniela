'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clear, fetchJson, load, peek } from '@/lib/clientCache';
import { useBodyScrollLock } from '@/lib/useBodyScrollLock';
import type { Trophy } from '@/lib/trophies';
import { CRESTS, DEFAULT_STYLE, LIGHTS, MOTTO_MAX, WALLS, WOODS, cleanMotto, sameStyle, sanitizeStyle, type CabinetStyle } from '@/lib/cabinet';
import { hueOf, initialsOf } from './Avatar';
import TrophyCabinet from './TrophyCabinet';

type TrophiesDTO = { trophies: Record<string, Trophy[]>; cabinets?: Record<string, CabinetStyle> };

// Las copas y los estilos de vitrina de todos los jugadores de la pandilla (una sola petición, en caché unos segundos)
export function useTrophies(meId: string, version: number): TrophiesDTO | null {
  const key = `trophies:${meId}`;
  const [data, setData] = useState<TrophiesDTO | null>(() => peek<TrophiesDTO>(key) ?? null);
  useEffect(() => {
    let alive = true;
    load(key, () => fetchJson<TrophiesDTO>('/api/trophies'), { ttl: 60_000, tag: version })
      .then((j) => alive && setData(j))
      .catch(() => {}); // sin datos no se enseña la vitrina: unas telarañas falsas serían injustas
    return () => {
      alive = false;
    };
  }, [key, version]);
  return data;
}

type Who = { playerId: string; name: string; avatar: number | null; meId: string; version: number };

// La vitrina, en una ventana propia que se abre con el botón (y se cierra con ×, Escape o tocando fuera).
// Si es la tuya, puedes personalizarla: madera, fondo, luz, escudo y lema de la placa.
export function TrophyModal({ playerId, name, avatar, meId, version, onClose }: Who & { onClose: () => void }) {
  useBodyScrollLock();
  const data = useTrophies(meId, version);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const mine = playerId === meId;

  const [override, setOverride] = useState<CabinetStyle | null>(null); // lo recién guardado (la caché tarda en refrescarse)
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<CabinetStyle>(DEFAULT_STYLE);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saved = override ?? sanitizeStyle(data?.cabinets?.[playerId]);
  const look = editing ? draft : saved;
  const list = data ? (data.trophies[playerId] ?? []) : [];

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

  async function send(body: unknown) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/cabinet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = (await res.json().catch(() => ({}))) as { error?: string; style?: unknown };
      if (!res.ok) throw new Error(j.error ?? 'No se pudo guardar tu vitrina.');
      clear('trophies:');
      setOverride(j.style ? sanitizeStyle(j.style) : DEFAULT_STYLE);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar tu vitrina.');
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div className="vtm-backdrop" onClick={onClose}>
      <style>{CSS}</style>
      <div className="vtm" role="dialog" aria-modal="true" aria-label={`Vitrina de ${name}`} onClick={(e) => e.stopPropagation()}>
        <button ref={closeBtn} type="button" className="vtm-close" aria-label="Cerrar la vitrina" onClick={onClose}>
          ×
        </button>
        {data ? (
          <div className={editing && list.length <= 3 ? 'vtm-cab vtm-sticky' : 'vtm-cab'}>
            <TrophyCabinet trophies={list} name={name} id={playerId} avatar={avatar} look={look} />
          </div>
        ) : (
          <p className="vtm-loading">Abriendo la vitrina…</p>
        )}
        {data && mine && !editing && (
          <button
            type="button"
            className="vte-open"
            onClick={() => {
              setDraft(saved);
              setError(null);
              setEditing(true);
            }}
          >
            Personalizar mi vitrina
          </button>
        )}
        {data && mine && editing && (
          <CabinetEditor
            playerId={playerId}
            draft={draft}
            setDraft={setDraft}
            name={name}
            avatar={avatar}
            saving={saving}
            error={error}
            changed={!sameStyle(draft, saved)}
            onSave={() => send(draft)}
            onReset={() => send({ reset: true })}
            onCancel={() => setEditing(false)}
          />
        )}
      </div>
    </div>,
    document.body
  );
}

function CabinetEditor({
  playerId,
  draft,
  setDraft,
  name,
  avatar,
  saving,
  error,
  changed,
  onSave,
  onReset,
  onCancel,
}: {
  playerId: string;
  draft: CabinetStyle;
  setDraft: (s: CabinetStyle) => void;
  name: string;
  avatar: number | null;
  saving: boolean;
  error: string | null;
  changed: boolean;
  onSave: () => void;
  onReset: () => void;
  onCancel: () => void;
}) {
  const nameHue = hueOf(name);
  const set = <K extends keyof CabinetStyle>(k: K, v: CabinetStyle[K]) => setDraft({ ...draft, [k]: v });
  return (
    <div className="vte">
      <h4>Personaliza tu vitrina</h4>

      <p className="vte-label">Madera</p>
      <div className="vte-row">
        {WOODS.map((w) => (
          <button key={w.id} type="button" className="vte-chip" aria-pressed={draft.wood === w.id} onClick={() => set('wood', w.id)}>
            <span className="vte-sw" style={{ backgroundImage: `url(${w.file})` }} />
            {w.label}
          </button>
        ))}
      </div>

      <p className="vte-label">Fondo</p>
      <div className="vte-row">
        {WALLS.map((w) => {
          const h = w.hue ?? nameHue;
          return (
            <button key={w.id} type="button" className="vte-chip" aria-pressed={draft.wall === w.id} onClick={() => set('wall', w.id)}>
              <span className="vte-dot" style={{ background: `linear-gradient(145deg, hsl(${h} ${w.sat + 14}% 30%), hsl(${h} ${w.sat}% 9%))` }} />
              {w.label}
            </button>
          );
        })}
      </div>

      <p className="vte-label">Luz</p>
      <div className="vte-row">
        {LIGHTS.map((l) => (
          <button key={l.id} type="button" className="vte-chip" aria-pressed={draft.light === l.id} onClick={() => set('light', l.id)}>
            <span className="vte-dot" style={{ background: `radial-gradient(circle at 50% 40%, #fff, ${l.beam} 45%, ${l.haze})` }} />
            {l.label}
          </button>
        ))}
      </div>

      <p className="vte-label">Escudo</p>
      <div className="vte-row">
        {CRESTS.map((c) => (
          <button key={c.id} type="button" className="vte-chip" aria-pressed={draft.crest === c.id} onClick={() => set('crest', c.id)}>
            <span className="vte-dot vte-crest">
              {c.id === 'valprimos' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src="/valprimos.png" alt="" width={30} height={29} />
              ) : avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="vte-photo" src={`/api/avatar/${playerId}?v=${avatar}`} alt="" width={36} height={36} />
              ) : (
                <b style={{ color: `hsl(${nameHue} 75% 82%)` }}>{initialsOf(name)}</b>
              )}
            </span>
            {c.label}
          </button>
        ))}
      </div>

      <label className="vte-label" htmlFor="vte-motto">
        Lema de la placa
      </label>
      <input
        id="vte-motto"
        className="vte-input"
        value={draft.motto}
        maxLength={MOTTO_MAX + 6}
        placeholder={`VITRINA DE ${name.toUpperCase()}`}
        onChange={(e) => set('motto', cleanMotto(e.target.value))}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
      />
      <p className="vte-help">Solo letras, números y barra (sin acentos), hasta {MOTTO_MAX}. Vacío: «Vitrina de {name}».</p>

      {error && (
        <p className="vte-error" role="alert">
          {error}
        </p>
      )}
      <div className="vte-actions">
        <button type="button" className="vte-save" disabled={saving || !changed} onClick={onSave}>
          {saving ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" className="vte-ghost" disabled={saving} onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className="vte-ghost vte-right" disabled={saving} onClick={onReset}>
          Restablecer
        </button>
      </div>
    </div>
  );
}

// Botón "Vitrina de tal": abre la vitrina de ese jugador
export default function TrophyButton({ mine = false, ...who }: Who & { mine?: boolean }) {
  const [open, setOpen] = useState(false);
  const data = useTrophies(who.meId, who.version);
  const n = data ? (data.trophies[who.playerId]?.length ?? 0) : null;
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
.vtm-cab { border-radius: 10px; }
.vtm-sticky { position: sticky; top: 0; z-index: 3; }

.vte-open {
  display: block; width: 100%; margin: 12px 0 2px; padding: 11px 14px; cursor: pointer; border-radius: 10px; font: inherit; font-weight: 700; letter-spacing: .02em;
  color: #3a2705; border: 1px solid #6b4608; background: linear-gradient(180deg, #fff0a8, #e9c25a 40%, #b8861f); box-shadow: 0 3px 10px rgba(0,0,0,.4);
}
.vte-open:active { transform: translateY(1px); }
.vte { margin-top: 10px; padding: 14px 14px 16px; border-radius: 12px; background: #0f1b20; border: 1px solid rgba(232,190,90,.4); color: #e9f0ec; text-align: left; }
.vte h4 { margin: 0 0 4px; font-family: var(--font-display, inherit); font-size: 22px; letter-spacing: .02em; color: #f6e7bf; }
.vte-label { display: block; margin: 12px 0 6px; font-size: 12px; font-weight: 700; letter-spacing: .09em; text-transform: uppercase; color: #dcc589; }
.vte-row { display: flex; flex-wrap: wrap; gap: 10px 8px; }
.vte-chip { display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 0; background: none; border: 0; cursor: pointer; font: inherit; font-size: 12px; color: #b9c7c4; }
.vte-chip[aria-pressed='true'] { color: #ffd23f; font-weight: 700; }
.vte-sw { width: 52px; height: 34px; border-radius: 8px; border: 2px solid rgba(255,225,160,.22); background-size: 190px; background-position: center; }
.vte-dot { display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; border-radius: 50%; border: 2px solid rgba(255,225,160,.22); overflow: hidden; }
.vte-crest { background: #1b0f07; }
.vte-crest b { font-size: 15px; }
.vte-photo { width: 100%; height: 100%; object-fit: cover; }
.vte-chip[aria-pressed='true'] .vte-sw, .vte-chip[aria-pressed='true'] .vte-dot { border-color: #ffd23f; box-shadow: 0 0 0 3px rgba(255,210,63,.3); }
.vte-chip:focus-visible { outline: 2px solid var(--foco, #ffd23f); outline-offset: 3px; border-radius: 8px; }
.vte-input { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px; border: 1px solid #355560; background: #0a1418; color: #fff4d2; font: inherit; font-size: 16px; letter-spacing: .06em; text-transform: uppercase; }
.vte-input:focus { outline: 2px solid var(--foco, #ffd23f); outline-offset: 1px; }
.vte-help { margin: 6px 0 0; font-size: 12px; color: #93aaa8; }
.vte-error { margin: 10px 0 0; padding: 8px 10px; border-radius: 8px; background: rgba(255,107,107,.12); border: 1px solid rgba(255,107,107,.45); color: #ffb3b3; font-size: 13px; }
.vte-actions { display: flex; align-items: center; gap: 8px; margin-top: 14px; }
.vte-save { padding: 10px 20px; border-radius: 9px; border: 1px solid #6b4608; cursor: pointer; font: inherit; font-weight: 700; color: #3a2705; background: linear-gradient(180deg, #fff0a8, #e9c25a 40%, #b8861f); }
.vte-save:disabled { opacity: .45; cursor: default; }
.vte-ghost { padding: 10px 12px; background: none; border: 0; cursor: pointer; font: inherit; color: #c9d6d3; text-decoration: underline; text-underline-offset: 3px; }
.vte-ghost:disabled { opacity: .45; cursor: default; }
.vte-right { margin-left: auto; }
@keyframes vtm-fade { from { opacity: 0; } }
@keyframes vtm-pop { from { opacity: 0; transform: translateY(14px) scale(.95); } }
@media (prefers-reduced-motion: reduce) { .vtm-backdrop, .vtm { animation: none; } .vtb { transition: none; } }
`;
