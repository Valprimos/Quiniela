'use client';

import { useState, type CSSProperties } from 'react';
import { Crest } from './SeasonRank';
import Avatar from './Avatar';
import type { StatsDTO } from '@/lib/stats';

// El pronóstico del grupo: alguien que pone siempre lo más votado, comparado con cada jugador
export function GroupPick({ stats, meId }: { stats: StatsDTO; meId: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const [round, setRound] = useState<number | null>(null);
  const c = stats.consensus;
  const { rounds, series } = stats.evolution;
  if (!c || !c.n || !stats.players.length) return null;

  // Rondas con algún partido votado; por defecto, la última
  const played = rounds.filter((r) => (c.matches ?? []).some((m) => m.round === r.key));
  const cur = played.find((r) => r.key === round) ?? played[played.length - 1];
  const list = (c.matches ?? []).filter((m) => m.round === cur?.key);
  const signs = (['1', 'X', '2'] as const).map((k) => ({ k, n: list.filter((m) => m.pick === k).length }));
  const at = cur ? played.indexOf(cur) : 0;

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
  // El grupo entra en la tabla donde le tocan sus puntos (no ocupa puesto)
  const table: (typeof rows[number] | null)[] = [...rows];
  table.splice(above, 0, null);
  const top = Math.max(1, c.points, ...rows.map((r) => r.p.points));
  const bar = (pts: number) => <span className="rankbar" style={{ width: `${(Math.max(0, pts) / top) * 100}%` }} />;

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

      <ol className="rank gp-rank">
        {table.map((r) => {
          if (!r)
            return (
              <li key="grupo" className="mn crowd">
                {bar(c.points)}
                <span className="pos">–</span>
                <span className="who">
                  <span className="gp-av" aria-hidden="true">👥</span>
                  <span className="whoname">El grupo</span>
                </span>
                <span className="delta" />
                <span className="pctpts">{Math.round((c.hits / c.n) * 100)}%</span>
                <span className="pts">{c.points}</span>
              </li>
            );
          const pos = 1 + rows.filter((x) => x.p.points > r.p.points).length;
          const id = r.p.playerId;
          const per = perOf.get(id) ?? [];
          const max = Math.max(1, ...per.map((v, i) => (v == null ? 0 : Math.abs(v - c.per[i]))));
          return (
            <li key={id} className={`${pos <= 3 ? `m${pos}` : 'mn'}${id === meId ? ' me' : ''}`}>
              {bar(r.p.points)}
              <span className="pos">{pos}</span>
              <span className="who">
                <button type="button" className="plink gp-btn" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>
                  <Avatar id={id} name={r.p.name} v={r.p.avatar} size={52} />
                  <span className="whotxt">
                    <span className="whoname">{r.p.name}</span>
                    {id === meId && <span className="metag">tú</span>}
                  </span>
                </button>
              </span>
              <span className="delta">
                {r.diff > 0 && <span className="up">+{r.diff}</span>}
                {r.diff < 0 && <span className="down">{r.diff}</span>}
                {r.diff === 0 && '='}
              </span>
              <span className="pctpts">{r.p.pct == null ? '' : `${Math.round(r.p.pct)}%`}</span>
              <span className="pts">{r.p.points}</span>
              {open === id && (
                <div className="breakdown">
                  <small>
                    Contra el grupo: {r.w} jornadas ganadas, {r.d} empatadas, {r.l} perdidas
                  </small>
                  <div className="gp-chart">
                    {rounds.map((round, i) => {
                      const v = per[i];
                      const diff = v == null ? null : v - c.per[i];
                      const h = diff ? (Math.abs(diff) / max) * 36 : 0;
                      return (
                        <div key={round.key} className="gp-col" aria-label={`${round.label}: ${v == null ? 'sin pronosticar' : `${v} puntos`}, el grupo ${c.per[i]}`}>
                          <div className="gp-bars">
                            {!!diff && <i className={diff > 0 ? 'up' : 'down'} style={{ height: `${h}%` }} />}
                            <span style={diff != null && diff < 0 ? { top: `${52 + h}%` } : { bottom: `${52 + h}%` }}>
                              {diff == null ? '–' : diff > 0 ? `+${diff}` : diff}
                            </span>
                          </div>
                          <small>{round.short}</small>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="gp-note">
        Toca un jugador para ver sus jornadas. La cifra de color es la diferencia con el grupo. Empate a votos: 1, luego X, luego 2.
      </p>

      {cur && (
        <div className="gp-matches">
          <div className="gp-nav">
            <button type="button" aria-label="Jornada anterior" disabled={at === 0} onClick={() => setRound(played[at - 1].key)}>
              ‹
            </button>
            <span>
              <b>Lo que pondría: {cur.label}</b>
              <small>{signs.map((x) => `${x.n} × ${x.k}`).join(', ')}</small>
            </span>
            <button type="button" aria-label="Jornada siguiente" disabled={at === played.length - 1} onClick={() => setRound(played[at + 1].key)}>
              ›
            </button>
          </div>
          <ul>
            {list.map((m) => {
              // En el pleno manda el marcador; en el resto, el signo
              const ok = m.pleno ? m.pts > 0 : m.pick === (m.homeScore > m.awayScore ? '1' : m.homeScore < m.awayScore ? '2' : 'X');
              const total = m.votes[0] + m.votes[1] + m.votes[2] || 1;
              return (
                <li key={m.id} className={ok ? 'ok' : 'ko'}>
                  <div className="gp-teams">
                    <span>
                      <Crest src={m.homeCrest} size={34} />
                      {m.home}
                    </span>
                    <b>
                      {m.homeScore} - {m.awayScore}
                    </b>
                    <span>
                      <Crest src={m.awayCrest} size={34} />
                      {m.away}
                    </span>
                  </div>
                  <p className="gp-verdict">
                    {m.pleno ? `Pleno al 15: pondría ${m.score ?? 'nada'}` : `Pondría ${m.pick}`}
                    <b>{ok ? `✓ +${m.pts}` : '✕ Falla'}</b>
                  </p>
                  {!m.pleno && (
                    <div className="gp-votes">
                      {(['1', 'X', '2'] as const).map((sign, i) => (
                        <span key={sign} className={m.pick === sign ? 'on' : undefined} style={{ '--w': `${(m.votes[i] / total) * 100}%` } as CSSProperties}>
                          <b>{sign}</b> {m.votes[i]}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </details>
  );
}
