'use client';

import { useEffect, useMemo, useState } from 'react';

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
type Info = { configured: boolean; devices: number; players: number; mine: number; specials: Special[] };

// Textos a elegir. {local}, {visitante}, {dia}, {hora} y {marcador} se rellenan con el partido especial elegido.
const PRESETS: { id: string; label: string; title: string; body: string }[] = [
  { id: 'nuevo', label: 'Partido especial nuevo', title: '⭐ Partido especial', body: '{local} – {visitante}, {dia} a las {hora}. Elige 1X2 (1 punto) o marcador exacto (3 puntos).' },
  { id: 'ultima', label: 'Última llamada', title: 'Última llamada', body: 'Se acerca {local} – {visitante} ({hora}). Si aún no has pronosticado, es ahora.' },
  { id: 'resultado', label: 'Ya hay resultado', title: 'Ya hay resultado', body: '{local} {marcador} {visitante}. Entra y mira cómo queda la clasificación.' },
  { id: 'adelantados', label: 'Partidos adelantados', title: 'Partidos adelantados', body: 'Hay partidos de otra jornada que se juegan antes. Entra y pronostica.' },
  { id: 'novedad', label: 'Novedad en la app', title: 'Novedad en la Quiniela', body: 'Hay cosas nuevas en la app. Entra y échale un vistazo.' },
  { id: 'libre', label: 'Escribir el mío', title: '', body: '' },
];

const dayFmt = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long' });
const hourFmt = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });

function fill(text: string, m: Special | undefined): string {
  if (!m) return text;
  const d = new Date(m.utc_date);
  const score = m.home_score != null && m.away_score != null ? `${m.home_score}-${m.away_score}` : '–';
  return text
    .replaceAll('{local}', m.home_name)
    .replaceAll('{visitante}', m.away_name)
    .replaceAll('{dia}', dayFmt.format(d).replace(',', ''))
    .replaceAll('{hora}', hourFmt.format(d))
    .replaceAll('{marcador}', score);
}

export default function BroadcastAdmin() {
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [matchId, setMatchId] = useState<number | null>(null);
  const [preset, setPreset] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  useEffect(() => {
    fetch('/api/admin/broadcast', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j: Info & { error?: string }) => {
        if (j.error) return setError(j.error);
        setInfo(j);
        setMatchId(j.specials[0]?.id ?? null);
      })
      .catch(() => setError('No se pudo cargar el estado de los avisos.'));
  }, []);

  const match = useMemo(() => info?.specials.find((s) => s.id === matchId), [info, matchId]);

  function choose(id: string, m: Special | undefined = match) {
    const p = PRESETS.find((x) => x.id === id)!;
    setPreset(id);
    setTitle(fill(p.title, m));
    setBody(fill(p.body, m));
  }

  function pickMatch(id: number) {
    setMatchId(id);
    // Si ya había un texto elegido de la lista, se vuelve a rellenar con el partido nuevo
    if (preset && preset !== 'libre') choose(preset, info?.specials.find((s) => s.id === id));
  }

  async function send(to: 'me' | 'all') {
    if (to === 'all' && !window.confirm(`¿Enviar este aviso a ${info?.devices ?? 0} dispositivos de ${info?.players ?? 0} jugadores?`)) return;
    setBusy(true);
    setError(null);
    setMsg(null);
    const res = await fetch('/api/admin/broadcast', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title, body, to }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(j.error ?? 'No se pudo enviar.');
    setMsg(
      `Enviado a ${j.sent} de ${j.total} dispositivos` +
        (j.removed ? ` · ${j.removed} ya no estaban activos y se han quitado` : '') +
        (j.failed ? ` · ${j.failed} con fallo` : '') +
        '.'
    );
    if (to === 'all') {
      setInfo((i) => (i ? { ...i, devices: i.devices - (j.removed ?? 0) } : i));
    }
  }

  const ready = title.trim().length > 0 && body.trim().length > 0 && title.length <= 60 && body.length <= 180;

  return (
    <div>
      {error && <p className="notice">{error}</p>}
      {msg && <p className="okmsg">{msg}</p>}
      {info && !info.configured && <p className="notice">Los avisos no están configurados en el servidor (faltan las claves VAPID).</p>}
      {info && (
        <p className="hint" style={{ marginTop: 0 }}>
          Llega a <b>{info.devices}</b> dispositivos de <b>{info.players}</b> jugadores con los avisos activados. Quien no los tenga activados no lo recibe;
          a quien tenga el móvil apagado le llega al encenderlo, hasta 12 h después. Primero puedes enviártelo solo a ti.
        </p>
      )}

      {info && info.specials.length > 0 && (
        <label className="hint" style={{ display: 'grid', gap: 4 }}>
          Partido especial para rellenar los textos
          <select value={matchId ?? ''} onChange={(e) => pickMatch(Number(e.target.value))}>
            {info.specials.map((s) => (
              <option key={s.id} value={s.id}>
                {s.home_name} – {s.away_name}
              </option>
            ))}
          </select>
        </label>
      )}

      <h3 className="sh small">Texto</h3>
      <div className="sa-chips" role="group" aria-label="Textos a elegir">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" className="seg-btn" aria-pressed={preset === p.id} onClick={() => choose(p.id)}>
            {p.label}
          </button>
        ))}
      </div>

      <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
        <input value={title} maxLength={60} placeholder="Título" onChange={(e) => setTitle(e.target.value)} aria-label="Título del aviso" />
        <textarea value={body} maxLength={180} rows={3} placeholder="Escribe lo que quieras (se puede cambiar el texto elegido)" onChange={(e) => setBody(e.target.value)} aria-label="Texto del aviso" />
        <small className="muted">
          {title.length}/60 título · {body.length}/180 texto
        </small>
      </div>

      <div className="bc-preview" aria-label="Así lo verán">
        <b>{title || 'Título'}</b>
        <span>{body || 'El texto del aviso aparecerá aquí.'}</span>
      </div>

      <div style={{ display: 'grid', gap: 8 }}>
        <button type="button" className="seg-btn" disabled={busy || !ready || !info?.configured || !info?.mine} onClick={() => send('me')}>
          Enviarme una prueba a mí
        </button>
        <button type="button" className="seg-btn" disabled={busy || !ready || !info?.configured || !info?.devices} onClick={() => send('all')}>
          {busy ? 'Enviando…' : 'Enviar a todos'}
        </button>
        {info && !info.mine && <small className="muted">Tú no tienes los avisos activados en este usuario: actívalos en el panel de notificaciones para poder probarlo.</small>}
      </div>
    </div>
  );
}
