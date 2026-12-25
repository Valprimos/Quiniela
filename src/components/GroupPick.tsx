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
    <details className="gp">
      <summary>
        <span>
          Si pusieras siempre lo más votado
          <small>
            {above === 0 ? 'Nadie supera al grupo' : `${above} de ${rows.length} ${above === 1 ? 'supera' : 'superan'} al grupo`}
          </small>
        </span>
        <b>{c.points} pts</b>
      </summary>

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
    </details>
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
