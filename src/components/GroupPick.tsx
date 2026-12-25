'use client';

import { useState } from 'react';
import Avatar from './Avatar';
import type { StatsDTO } from '@/lib/stats';

// El pronóstico del grupo: alguien que pone siempre lo más votado, comparado con cada jugador
export function GroupPick({ stats, meId }: { stats: StatsDTO; meId: string }) {
  const [who, setWho] = useState(meId);
  const c = stats.consensus;
  const { rounds, series } = stats.evolution;
  if (!c || !c.n || !stats.players.length) return null;

  const perOf = new Map(series.map((s) => [s.playerId, s.per]));
  const rows = stats.players
    .map((p) => {
      let w = 0, d = 0, l = 0;
      (perOf.get(p.playerId) ?? []).forEach((v, i) => {
        if (v == null) return;
        if (v > c.per[i]) w++;
        else if (v < c.per[i]) l++;
        else d++;
      });
      return { p, diff: p.points - c.points, w, d, l };
    })
    .sort((a, b) => b.p.points - a.p.points || a.p.name.localeCompare(b.p.name, 'es'));
  const above = rows.filter((r) => r.diff > 0).length;
  const sel = rows.find((r) => r.p.playerId === who) ?? rows[0];
  const per = perOf.get(sel.p.playerId) ?? [];
  const max = Math.max(1, ...per.map((v, i) => (v == null ? 0 : Math.abs(v - c.per[i]))));
  const groupRow = (
    <li key="grupo" className="gp-row crowd">
      <span className="gp-av" aria-hidden="true">👥</span>
      <span className="gp-name">
        El grupo<small>{c.hits} aciertos de {c.n}</small>
      </span>
      <b>{c.points}</b>
    </li>
  );

  return (
    <section className="gp">
      <div className="gp-hero">
        <b>{c.points}</b>
        <div>
          <p>puntos poniendo siempre lo más votado</p>
          <small>
            {above === 0 ? 'Nadie le gana al grupo.' : `${above} de ${rows.length} ${above === 1 ? 'le gana' : 'le ganan'} al grupo.`}
          </small>
        </div>
      </div>

      <ol className="gp-table">
        {rows.map((r, i) => (
          <FragmentRow key={r.p.playerId} showGroup={r.diff <= 0 && (i === 0 || rows[i - 1].diff > 0)} group={groupRow}>
            <li className="gp-row">
              <button type="button" aria-pressed={r.p.playerId === sel.p.playerId} onClick={() => setWho(r.p.playerId)}>
                <Avatar id={r.p.playerId} name={r.p.name} v={r.p.avatar} size={30} />
                <span className="gp-name">
                  {r.p.name}
                  <small>Jornadas: {r.w} ganadas, {r.d} empatadas, {r.l} perdidas</small>
                </span>
                <em className={r.diff > 0 ? 'up' : r.diff < 0 ? 'down' : ''}>{r.diff > 0 ? `+${r.diff}` : r.diff}</em>
                <b>{r.p.points}</b>
              </button>
            </li>
          </FragmentRow>
        ))}
        {above === rows.length && groupRow}
      </ol>

      <p className="gp-title">{sel.p.name} contra el grupo, jornada a jornada</p>
      <div className="gp-chart">
        {rounds.map((r, i) => {
          const v = per[i];
          const diff = v == null ? null : v - c.per[i];
          const h = diff ? (Math.abs(diff) / max) * 44 : 0;
          return (
            <div key={r.key} className="gp-col" aria-label={`${r.label}: ${v == null ? 'sin pronosticar' : `${v} puntos`}, el grupo ${c.per[i]}`}>
              <div className="gp-bars">
                {diff != null && diff !== 0 && (
                  <i className={diff > 0 ? 'up' : 'down'} style={{ height: `${h}%` }} />
                )}
                <span style={diff != null && diff < 0 ? { top: `${52 + h}%` } : { bottom: `${52 + h}%` }}>
                  {diff == null ? '–' : diff > 0 ? `+${diff}` : diff}
                </span>
              </div>
              <small>{r.short}</small>
            </div>
          );
        })}
      </div>
      <p className="gp-note">
        Toca un jugador para ver su gráfica. No pronosticar resta en el total. Si hay empate a votos se toma 1, luego X, luego 2
        {c.ties > 0 && ` (ha pasado en ${c.ties} ${c.ties === 1 ? 'partido' : 'partidos'})`}.
      </p>
    </section>
  );
}

function FragmentRow({ showGroup, group, children }: { showGroup: boolean; group: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      {showGroup && group}
      {children}
    </>
  );
}

// Cuánto pone cada uno de 1, X y 2, frente a lo que sale de verdad
export function PickShare({ stats, meId }: { stats: StatsDTO; meId: string }) {
  const res = stats.group.results;
  const list = [
    { id: 'real', name: 'Lo que sale', n: [res['1'], res.X, res['2']] },
    ...stats.players
      .filter((p) => p.played > 0)
      .map((p) => ({ id: p.playerId, name: p.name, n: [p.byPick['1'].n, p.byPick.X.n, p.byPick['2'].n] }))
      .sort((a, b) => b.n[1] / (b.n[0] + b.n[1] + b.n[2]) - a.n[1] / (a.n[0] + a.n[1] + a.n[2])),
  ];

  return (
    <div className="ps">
      <p className="ps-key">
        <span className="k0">1 local</span>
        <span className="k1">X empate</span>
        <span className="k2">2 visitante</span>
      </p>
      <ul>
        {list.map((r) => {
          const total = r.n[0] + r.n[1] + r.n[2] || 1;
          return (
            <li key={r.id} className={r.id === 'real' ? 'real' : r.id === meId ? 'me' : undefined}>
              <span className="ps-name">{r.name}</span>
              <div className="ps-bar">
                {r.n.map((n, i) => (
                  <i key={i} className={`k${i}`} style={{ flexGrow: n, display: n ? undefined : 'none' }}>
                    {n / total >= 0.12 && `${Math.round((n / total) * 100)}%`}
                  </i>
                ))}
              </div>
              <small>
                1: {r.n[0]} · X: {r.n[1]} · 2: {r.n[2]}
              </small>
            </li>
          );
        })}
      </ul>
      <p className="gp-note">Ordenado por quién marca más empates.</p>
    </div>
  );
}
