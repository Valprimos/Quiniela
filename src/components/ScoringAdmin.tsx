'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AWARDS, AWARD_GROUP_LABEL } from '@/lib/seasonPicks';
import { DEFAULT_SCORING, MAX_POINTS_PER_ITEM, sameScoring, type ScoringConfig } from '@/lib/scoringConfig';
import { clear as clearCache } from '@/lib/clientCache';

// Panel de admin > Puntuación: cuánto suma cada cosa en esta pandilla.
// Los puntos se calculan al momento con los resultados y pronósticos guardados, así que al cambiarlos se
// recalcula toda la temporada en curso (también lo ya jugado). Las temporadas archivadas no cambian.

type NumKey = 'sign' | 'pleno' | 'specialSign' | 'specialExact' | 'seasonExact' | 'seasonZone' | 'seasonZoneExact' | 'finalist' | 'champion';

const MATCH_ROWS: { key: NumKey; label: string; hint: string }[] = [
  { key: 'sign', label: 'Acertar el 1X2', hint: 'Partido normal de La Liga o la Champions' },
  { key: 'pleno', label: 'Pleno al 15', hint: 'Acertar el marcador exacto del penúltimo partido' },
  { key: 'specialSign', label: 'Partido especial: 1X2', hint: 'Si el jugador elige quién gana' },
  { key: 'specialExact', label: 'Partido especial: marcador exacto', hint: 'Si el jugador elige el marcador (entonces no hay 1X2)' },
];
const SEASON_ROWS: { key: NumKey; label: string; hint: string }[] = [
  { key: 'seasonExact', label: 'Posición exacta', hint: 'Equipo en su puesto, fuera de los puestos clave' },
  { key: 'seasonZone', label: 'Puesto clave acertado', hint: 'Equipo en el tramo correcto (Champions, Europa League, descenso…) pero en otra posición' },
  { key: 'seasonZoneExact', label: 'Posición exacta en un puesto clave', hint: 'En total: no se suma a lo anterior' },
  { key: 'finalist', label: 'Finalista de la Champions', hint: 'Cada finalista acertado' },
  { key: 'champion', label: 'Campeón de la Champions', hint: 'En total por su equipo: no se suma al de finalista' },
];

function Stepper({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  const set = (n: number) => onChange(Math.max(0, Math.min(MAX_POINTS_PER_ITEM, Math.round(n))));
  return (
    <div className="sc-step">
      <button type="button" aria-label={`Quitar un punto: ${label}`} onClick={() => set(value - 1)} disabled={value <= 0}>
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={MAX_POINTS_PER_ITEM}
        value={value}
        aria-label={label}
        onChange={(e) => set(e.target.value === '' ? 0 : Number(e.target.value))}
        onFocus={(e) => e.target.select()}
      />
      <button type="button" aria-label={`Sumar un punto: ${label}`} onClick={() => set(value + 1)} disabled={value >= MAX_POINTS_PER_ITEM}>
        +
      </button>
    </div>
  );
}

export default function ScoringAdmin({ onChanged }: { onChanged: () => void }) {
  const [saved, setSaved] = useState<ScoringConfig | null>(null);
  const [draft, setDraft] = useState<ScoringConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetch('/api/admin/scoring', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (j.error) return setError(j.error);
        setError(null);
        setSaved(j.scoring);
        setDraft(j.scoring);
      })
      .catch(() => setError('No se pudieron cargar los puntos.'));
  }, []);
  useEffect(load, [load]);

  const dirty = useMemo(() => !!saved && !!draft && !sameScoring(saved, draft), [saved, draft]);
  const isDefault = !!draft && sameScoring(draft, DEFAULT_SCORING);

  const setNum = (k: NumKey, n: number) => setDraft((d) => (d ? { ...d, [k]: n } : d));
  const setAward = (k: string, n: number) => setDraft((d) => (d ? { ...d, awards: { ...d.awards, [k]: n } } : d));

  async function save() {
    if (!draft) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/scoring', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ scoring: draft }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(j.error ?? 'No se pudo guardar.');
      } else {
        setError(null);
        setSaved(j.scoring);
        setDraft(j.scoring);
        setMsg('Guardado. La clasificación ya usa estos puntos.');
        clearCache(); // que Estadísticas y demás se recalculen con los nuevos puntos
        onChanged();
      }
    } catch {
      setError('Sin conexión.');
    }
    setBusy(false);
  }

  if (!draft) return error ? <p className="notice">{error}</p> : <p className="muted">Cargando…</p>;

  const row = (r: { key: NumKey; label: string; hint: string }) => (
    <li key={r.key} className="sc-row">
      <div>
        <b>{r.label}</b>
        <small>{r.hint}</small>
      </div>
      <Stepper value={draft[r.key]} onChange={(n) => setNum(r.key, n)} label={r.label} />
    </li>
  );

  return (
    <div className="sc-adm">
      {error && <p className="notice">{error}</p>}
      {msg && <p className="okmsg">{msg}</p>}
      <p className="hint" style={{ marginTop: 0 }}>
        Define cuánto suma cada cosa en tu pandilla. Los puntos se calculan al momento con los resultados y pronósticos guardados:{' '}
        <b>al cambiarlos se recalcula toda la temporada en curso</b>, también lo ya jugado. Las temporadas archivadas no cambian.
      </p>

      <h3 className="sh small">Partidos</h3>
      <ul className="sc-list">{MATCH_ROWS.map(row)}</ul>

      <h3 className="sh small">Predicciones de temporada</h3>
      <ul className="sc-list">{SEASON_ROWS.map(row)}</ul>

      <h3 className="sh small">Premios individuales</h3>
      {(['liga', 'champions', 'mundial'] as const).map((g) => (
        <div key={g} className="sc-group">
          <p className="sc-gname">{AWARD_GROUP_LABEL[g]}</p>
          <ul className="sc-list">
            {AWARDS.filter((a) => a.group === g).map((a) => (
              <li key={a.key} className="sc-row">
                <div>
                  <b>{a.label}</b>
                </div>
                <Stepper value={draft.awards[a.key] ?? a.pts} onChange={(n) => setAward(a.key, n)} label={`${AWARD_GROUP_LABEL[g]}: ${a.label}`} />
              </li>
            ))}
          </ul>
        </div>
      ))}

      <div className="sc-actions">
        <button type="button" className="primary" onClick={save} disabled={busy || !dirty}>
          {busy ? 'Guardando…' : dirty ? 'Guardar puntos' : 'Sin cambios'}
        </button>
        <button type="button" className="link" onClick={() => setDraft(DEFAULT_SCORING)} disabled={busy || isDefault}>
          Volver a los puntos de siempre
        </button>
      </div>
      {dirty && <p className="hint">Tienes cambios sin guardar.</p>}
    </div>
  );
}
