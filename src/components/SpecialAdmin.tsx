'use client';

import { useCallback, useEffect, useState } from 'react';

type Special = {
  id: number;
  stage: string | null;
  utc_date: string;
  status: string;
  home_name: string;
  away_name: string;
  home_score: number | null;
  away_score: number | null;
};

const when = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

async function call(url: string, method: string, body: unknown): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, error: json.error };
}

// Partidos especiales: crear el partido, meter el resultado (a los 90 minutos) o quitarlo.
export default function SpecialAdmin({ onChanged }: { onChanged: () => void }) {
  const [matches, setMatches] = useState<Special[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ home: '', away: '', label: 'Copa del Rey', when: '', homeCrest: '', awayCrest: '' });
  const [score, setScore] = useState<Record<number, { h: string; a: string }>>({});

  const load = useCallback(() => {
    fetch('/api/admin/special', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => (j.error ? setError(j.error) : (setError(null), setMatches(j.matches))))
      .catch(() => setError('No se pudieron cargar los partidos especiales.'));
  }, []);
  useEffect(load, [load]);

  async function done(r: { ok: boolean; error?: string }, ok: string) {
    setBusy(false);
    if (!r.ok) return setError(r.error ?? 'No se pudo guardar.');
    setError(null);
    setMsg(ok);
    load();
    onChanged();
  }

  async function create() {
    setBusy(true);
    const r = await call('/api/admin/special', 'POST', {
      home: form.home,
      away: form.away,
      label: form.label,
      utcDate: form.when ? new Date(form.when).toISOString() : '',
      homeCrest: form.homeCrest,
      awayCrest: form.awayCrest,
    });
    if (r.ok) setForm({ home: '', away: '', label: 'Copa del Rey', when: '', homeCrest: '', awayCrest: '' });
    await done(r, 'Partido especial creado.');
  }

  async function saveResult(m: Special) {
    const d = score[m.id];
    const h = d?.h ?? (m.home_score == null ? '' : String(m.home_score));
    const a = d?.a ?? (m.away_score == null ? '' : String(m.away_score));
    if (h === '' || a === '') return;
    setBusy(true);
    await done(await call('/api/admin/fix-result', 'POST', { matchId: m.id, homeScore: Number(h), awayScore: Number(a), status: 'FINISHED' }), 'Resultado guardado.');
  }

  async function reopen(m: Special) {
    setBusy(true);
    await done(await call('/api/admin/fix-result', 'POST', { matchId: m.id, homeScore: null, awayScore: null, status: 'TIMED' }), 'Partido reabierto.');
  }

  async function remove(m: Special) {
    if (!window.confirm(`¿Quitar ${m.home_name} – ${m.away_name}? Se borran también los pronósticos.`)) return;
    setBusy(true);
    await done(await call('/api/admin/special', 'DELETE', { id: m.id }), 'Partido quitado.');
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div>
      {error && <p className="notice">{error}</p>}
      {msg && <p className="okmsg">{msg}</p>}
      <p className="hint" style={{ marginTop: 0 }}>
        Un partido especial sale en una ventanita al entrar en la app y en Pronósticos hasta 48 h después de empezar. Cada jugador elige 1X2
        (1 punto) o marcador exacto (3 puntos). Suma en la clasificación combinada. El resultado que pongas es el de los <b>90 minutos</b>.
      </p>

      <h3 className="sh small">Nuevo partido</h3>
      <div className="xg-list" style={{ display: 'grid', gap: 8 }}>
        <input placeholder="Local (ej. Real Ávila)" value={form.home} onChange={set('home')} aria-label="Equipo local" />
        <input placeholder="Visitante (ej. Getafe)" value={form.away} onChange={set('away')} aria-label="Equipo visitante" />
        <input placeholder="Competición y ronda" value={form.label} onChange={set('label')} aria-label="Competición y ronda" />
        <input type="datetime-local" value={form.when} onChange={set('when')} aria-label="Fecha y hora (hora de tu móvil)" />
        <input placeholder="Escudo local (opcional, URL o /ruta)" value={form.homeCrest} onChange={set('homeCrest')} aria-label="Escudo del local" />
        <input placeholder="Escudo visitante (opcional)" value={form.awayCrest} onChange={set('awayCrest')} aria-label="Escudo del visitante" />
        <p className="hint" style={{ margin: 0 }}>Si el equipo ya está en La Liga o la Champions, su escudo se pone solo.</p>
        <button type="button" className="seg-btn" onClick={create} disabled={busy || !form.home.trim() || !form.away.trim() || !form.when}>
          {busy ? 'Guardando…' : 'Crear partido'}
        </button>
      </div>

      <h3 className="sh small">Partidos de esta temporada</h3>
      {!matches && !error && <p className="muted">Cargando…</p>}
      {matches && matches.length === 0 && <p className="muted">Todavía no hay ninguno.</p>}
      {matches && matches.length > 0 && (
        <ul className="xg-list">
          {matches.map((m) => {
            const h = score[m.id]?.h ?? (m.home_score == null ? '' : String(m.home_score));
            const a = score[m.id]?.a ?? (m.away_score == null ? '' : String(m.away_score));
            return (
              <li key={m.id}>
                <span className="xg-t">
                  <b>
                    {m.home_name} – {m.away_name}
                  </b>
                  <small>
                    {when.format(new Date(m.utc_date))} · {m.stage ?? 'Partido especial'} · {m.status === 'FINISHED' ? 'terminado' : 'pendiente'}
                  </small>
                </span>
                <input
                  inputMode="numeric"
                  placeholder="Local"
                  aria-label={`Goles de ${m.home_name} a los 90 minutos`}
                  value={h}
                  onChange={(e) => setScore((x) => ({ ...x, [m.id]: { h: e.target.value, a } }))}
                />
                <input
                  inputMode="numeric"
                  placeholder="Visit."
                  aria-label={`Goles de ${m.away_name} a los 90 minutos`}
                  value={a}
                  onChange={(e) => setScore((x) => ({ ...x, [m.id]: { h, a: e.target.value } }))}
                />
                <button type="button" className="seg-btn" onClick={() => saveResult(m)} disabled={busy || h === '' || a === ''}>
                  {m.status === 'FINISHED' ? 'Actualizar' : 'Guardar resultado'}
                </button>
                {m.status === 'FINISHED' && (
                  <button type="button" className="seg-btn" onClick={() => reopen(m)} disabled={busy}>
                    Reabrir
                  </button>
                )}
                <button type="button" className="seg-btn" onClick={() => remove(m)} disabled={busy}>
                  Quitar
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
