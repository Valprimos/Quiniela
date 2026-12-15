'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useScoring } from './ScoringContext';
import { pts as ptsText } from '@/lib/scoringConfig';

type Special = {
  id: number;
  stage: string | null;
  utc_date: string;
  status: string;
  home_name: string;
  away_name: string;
  home_score: number | null;
  away_score: number | null;
  special_hidden?: boolean | null;
  special_hide_hours?: number | null;
  finished_at?: string | null;
};
type Team = { name: string; crest: string | null };

const when = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const COMPETITIONS = ['Copa del Rey', 'Supercopa de España', 'Amistoso'];
const COPA_ROUNDS = ['Primera ronda', 'Segunda ronda', 'Dieciseisavos', 'Octavos', 'Cuartos', 'Semifinal', 'Final'];
const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

async function call(url: string, method: string, body: unknown): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, error: json.error };
}

function Crest({ src }: { src: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" /> : <span className="sa-nocrest" />;
}

// Elegir un equipo con un toque: lista de los ya guardados (con su escudo), buscador y, si no está, "equipo nuevo"
function TeamPicker({ title, teams, value, onChange }: { title: string; teams: Team[]; value: Team | null; onChange: (t: Team | null) => void }) {
  const [q, setQ] = useState('');
  const [crestUrl, setCrestUrl] = useState('');
  const found = useMemo(() => {
    const n = norm(q);
    return teams.filter((t) => !n || norm(t.name).includes(n));
  }, [teams, q]);
  const exact = teams.some((t) => norm(t.name) === norm(q));

  if (value) {
    return (
      <div className="sa-team">
        <b>{title}</b>
        <div className="sa-picked">
          <Crest src={value.crest} />
          <span>{value.name}</span>
          <button type="button" className="seg-btn" onClick={() => { onChange(null); setQ(''); setCrestUrl(''); }}>
            Cambiar
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="sa-team">
      <b>{title}</b>
      <input placeholder="Busca un equipo…" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Buscar equipo ${title.toLowerCase()}`} />
      <div className="sa-list" role="listbox" aria-label={`Equipos guardados (${title.toLowerCase()})`}>
        {found.map((t) => (
          <button key={t.name} type="button" className="sa-opt" onClick={() => onChange(t)}>
            <Crest src={t.crest} />
            <span>{t.name}</span>
          </button>
        ))}
        {found.length === 0 && <p className="muted" style={{ margin: 4 }}>No hay ninguno con ese nombre.</p>}
      </div>
      {q.trim() && !exact && (
        <>
          <input placeholder="Escudo del equipo nuevo (opcional, URL)" value={crestUrl} onChange={(e) => setCrestUrl(e.target.value)} aria-label="Escudo del equipo nuevo" />
          <button type="button" className="sa-opt new" onClick={() => onChange({ name: q.trim(), crest: crestUrl.trim() || null })}>
            ＋ Usar «{q.trim()}» como equipo nuevo
          </button>
        </>
      )}
    </div>
  );
}

// Partidos especiales: crear el partido, meter el resultado (a los 90 minutos) o quitarlo.
export default function SpecialAdmin({ onChanged }: { onChanged: () => void }) {
  const scoring = useScoring();
  const [matches, setMatches] = useState<Special[] | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [home, setHome] = useState<Team | null>(null);
  const [away, setAway] = useState<Team | null>(null);
  const [label, setLabel] = useState('Copa del Rey · ');
  const [date, setDate] = useState('');
  const [score, setScore] = useState<Record<number, { h: string; a: string }>>({});

  const load = useCallback(() => {
    fetch('/api/admin/special', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => (j.error ? setError(j.error) : (setError(null), setMatches(j.matches), setTeams(j.teams ?? []), setNeedsMigration(!!j.needsMigration))))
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
    if (!home || !away) return;
    setBusy(true);
    const r = await call('/api/admin/special', 'POST', {
      home: home.name,
      away: away.name,
      homeCrest: home.crest ?? '',
      awayCrest: away.crest ?? '',
      label: label.replace(/[\s·]+$/, ''),
      utcDate: date ? new Date(date).toISOString() : '',
    });
    if (r.ok) {
      setHome(null);
      setAway(null);
      setDate('');
      setLabel('Copa del Rey · ');
    }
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

  async function setVis(m: Special, patch: { hidden?: boolean; hideHours?: number }) {
    setBusy(true);
    await done(await call('/api/admin/special', 'PATCH', { id: m.id, ...patch }), patch.hidden === undefined ? 'Guardado.' : patch.hidden ? 'Partido oculto.' : 'Partido visible.');
  }

  // Cuándo se oculta (o si ya está oculto), para enseñarlo bajo cada partido
  function visibilityText(m: Special): string {
    if (m.special_hidden) return 'Oculto (a mano)';
    if (m.status !== 'FINISHED') return 'Visible hasta que termine';
    const hours = m.special_hide_hours ?? 24;
    if (hours <= 0) return 'Visible hasta que lo ocultes a mano';
    const end = (m.finished_at ? new Date(m.finished_at).getTime() : new Date(m.utc_date).getTime() + 3 * 3600e3) + hours * 3600e3;
    return end <= Date.now() ? 'Oculto (ya pasó el plazo)' : `Se oculta solo el ${when.format(new Date(end))}`;
  }

  async function remove(m: Special) {
    if (!window.confirm(`¿Quitar ${m.home_name} – ${m.away_name}? Se borran también los pronósticos.`)) return;
    setBusy(true);
    await done(await call('/api/admin/special', 'DELETE', { id: m.id }), 'Partido quitado.');
  }

  const isCopa = label.startsWith('Copa del Rey');
  const ready = !!home && !!away && !!date && home.name !== away.name;

  return (
    <div>
      {error && <p className="notice">{error}</p>}
      {msg && <p className="okmsg">{msg}</p>}
      <p className="hint" style={{ marginTop: 0 }}>
        Un partido especial sale arriba de Pronósticos hasta unas horas después de terminar (las eliges en cada partido) o hasta que lo ocultes a mano. Cada jugador elige 1X2 ({ptsText(scoring.specialSign)}) o marcador exacto
        ({ptsText(scoring.specialExact)}; lo puedes cambiar en Puntuación). Suma en la clasificación combinada. El resultado que pongas es el de los <b>90 minutos</b>.
      </p>

      <h3 className="sh small">Nuevo partido</h3>
      <div style={{ display: 'grid', gap: 10 }}>
        <TeamPicker title="Local" teams={teams} value={home} onChange={setHome} />
        <TeamPicker title="Visitante" teams={teams} value={away} onChange={setAway} />

        <div className="sa-team">
          <b>Competición</b>
          <div className="sa-chips" role="group" aria-label="Competición">
            {COMPETITIONS.map((c) => (
              <button key={c} type="button" className="seg-btn" aria-pressed={label.startsWith(c)} onClick={() => setLabel(`${c} · `)}>
                {c}
              </button>
            ))}
          </div>
          {isCopa && (
            <div className="sa-chips" role="group" aria-label="Ronda">
              {COPA_ROUNDS.map((r) => (
                <button key={r} type="button" className="seg-btn" aria-pressed={label === `Copa del Rey · ${r}`} onClick={() => setLabel(`Copa del Rey · ${r}`)}>
                  {r}
                </button>
              ))}
            </div>
          )}
          <input value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Competición y ronda (se puede editar)" />
        </div>

        <label className="hint" style={{ display: 'grid', gap: 4, margin: 0 }}>
          Día y hora (la de tu móvil)
          <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>

        <button type="button" className="seg-btn" onClick={create} disabled={busy || !ready}>
          {busy ? 'Guardando…' : 'Crear partido'}
        </button>
        {home && away && home.name === away.name && <p className="notice">Local y visitante son el mismo equipo.</p>}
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
                <div className="sa-vis">
                  <span className="muted">{needsMigration ? 'Para poder ocultarlo hay que ejecutar la migración 14.' : visibilityText(m)}</span>
                  <label>
                    Ocultar solo
                    <select
                      value={String(m.special_hide_hours ?? 24)}
                      disabled={busy || needsMigration}
                      onChange={(e) => setVis(m, { hideHours: Number(e.target.value) })}
                      aria-label="Horas después del final en las que se oculta solo"
                    >
                      <option value="6">6 h</option>
                      <option value="12">12 h</option>
                      <option value="24">24 h</option>
                      <option value="48">48 h</option>
                      <option value="0">Nunca</option>
                    </select>
                    después del final
                  </label>
                  <button type="button" className="seg-btn" disabled={busy || needsMigration} onClick={() => setVis(m, { hidden: !m.special_hidden })}>
                    {m.special_hidden ? 'Mostrar' : 'Ocultar ya'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
