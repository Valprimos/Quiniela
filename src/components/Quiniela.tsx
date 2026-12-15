'use client';

import Brand from './Brand';
import { FormEvent, useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import Stats from './Stats';
import CompLogo from './CompLogo';
import NotifyPanel from './NotifyPanel';
import UserMenu from './UserMenu';
import InvitePanel from './InvitePanel';
import ProfilePanel, { type ProfileFocus } from './ProfilePanel';
import LoginForm from './LoginForm';
import Avatar from './Avatar';
import { AppSkeleton, MatchesSkeleton, RankingSkeleton } from './Skeleton';
import { clear as clearCache } from '@/lib/clientCache';
import { TrophyModal } from './TrophyButton';
import PlayerProfileModal, { ProfileCtx, useProfile, type ProfileTarget } from './PlayerProfile';
import { unsubscribeBrowser } from '@/lib/pushClient';
import TeamModal from './TeamModal';
import H2HModal from './H2HModal';
import Archive from './Archive';
import AdminPanel from './AdminPanel';
import SeasonPicks from './SeasonPicks';
import SeasonChip, { useSeasonBrief } from './SeasonChip';
import PinInput from './PinInput';
import { ScoringCtx, useScoring } from './ScoringContext';
import { DEFAULT_SCORING, pts as ptsText, type ScoringConfig } from '@/lib/scoringConfig';

type Pick = '1' | 'X' | '2';
const TABS = [
  { key: 'pronosticos', label: 'Pronósticos' },
  { key: 'clasificacion', label: 'Clasificación' },
  { key: 'estadisticas', label: 'Estadísticas' },
] as const;
type TabKey = (typeof TABS)[number]['key'];
type Mark = 'G' | 'E' | 'P';
type Team = { name: string; crest: string | null; pos: number | null; form: Mark[] };
type MatchDTO = {
  id: number;
  utcDate: string;
  status: string;
  home: Team;
  away: Team;
  homeScore: number | null;
  awayScore: number | null;
  result: Pick | null;
  liveResult: Pick | null;
  provisional: boolean;
  started: boolean;
  locked: boolean;
  isPleno: boolean;
  // Datos para los partidos que salen fuera de su jornada (próximos y especiales)
  competition: string;
  matchday: number;
  label: string;
  isSpecial: boolean;
  myPick: Pick | null;
  myPlenoGuess: { home: number; away: number } | null;
  picks: { playerId: string; name: string; avatar: number | null; pick: Pick; plenoGuess: { home: number; away: number } | null }[];
};
type RankRow = {
  playerId: string;
  name: string;
  avatar: number | null;
  points: number;
  delta: number;
  maxPts: number;
  live: number;
  // Solo en la combinada: puntos por competición (PD, CL y ESP = partidos especiales)
  byComp?: Record<string, number>;
};
type CompetitionInfo = { code: string; name: string; short: string };
type StateDTO = {
  me: { id: string; name: string; admin: boolean; superAdmin?: boolean; avatar: number | null; group: string };
  season: number;
  competition: string;
  competitions: CompetitionInfo[];
  matchday: number;
  stageLabel: string | null;
  currentMatchday: number;
  matchdays: number[];
  matches: MatchDTO[];
  finished: number;
  finishedTotal: number;
  finishedTotalCombined: number;
  jornadaComplete: boolean;
  jornadaLive: boolean;
  liveCount: number;
  // partidos en juego dentro del alcance de cada clasificación
  live?: { jornada: number; general: number; combinada: number };
  rankingJornada: RankRow[];
  rankingGeneral: RankRow[];
  rankingCombinada: RankRow[];
  // Partidos especiales visibles, próximos partidos fuera de la jornada que se ve, y cuántos especiales hay ya jugados
  specials?: MatchDTO[];
  upcoming?: MatchDTO[];
  specialFinished?: number;
  specialPast?: number; // especiales ya jugados, con o sin resultado (los del historial)
  // Lo que suma cada cosa en esta pandilla (la define un admin en Panel de admin > Puntuación)
  scoring?: ScoringConfig;
  syncNotice: string[] | null;
};

const PICKS: Pick[] = ['1', 'X', '2'];

// Un partido puede estar en la jornada que se ve, en "Próximos partidos" o en "Partido especial":
// un pronóstico tiene que actualizarse esté donde esté.
function patchMatch(d: StateDTO, id: number, patch: Partial<MatchDTO>): StateDTO {
  const f = (x: MatchDTO) => (x.id === id ? { ...x, ...patch } : x);
  return { ...d, matches: d.matches.map(f), specials: d.specials?.map(f), upcoming: d.upcoming?.map(f) };
}
const MARK_TXT: Record<Mark, string> = { G: 'ganó', E: 'empató', P: 'perdió' };

function whenLabel(m: MatchDTO): string {
  switch (m.status) {
    case 'IN_PLAY':
    case 'LIVE':
      return 'En juego';
    case 'PAUSED':
      return 'Descanso';
    case 'FINISHED':
      return 'Final';
    case 'POSTPONED':
      return 'Aplazado';
    case 'SUSPENDED':
      return 'Suspendido';
    case 'CANCELLED':
      return 'Cancelado';
  }
  const d = new Date(m.utcDate);
  const day = d.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
  const hour = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  return `${day}, ${hour}`;
}

function pickLabel(p: Pick, m: MatchDTO): string {
  return p === '1' ? `Gana ${m.home.name}` : p === '2' ? `Gana ${m.away.name}` : 'Empate';
}

function untilLabel(ms: number): string {
  const min = Math.round(ms / 60000);
  if (min < 1) return 'en menos de un minuto';
  if (min < 60) return `en ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `en ${h} h${min % 60 ? ` ${min % 60} min` : ''}`;
  const d = Math.round(h / 24);
  return `en ${d} ${d === 1 ? 'día' : 'días'}`;
}

function FormDots({ form }: { form: Mark[] }) {
  if (!form.length) return null;
  return (
    <span
      className="form"
      role="img"
      aria-label={`Últimos partidos: ${form.map((f) => MARK_TXT[f]).join(', ')}`}
    >
      {form.map((f, i) => (
        <i key={i} className={`f f-${f}`} />
      ))}
    </span>
  );
}

function TeamLine({
  team,
  score,
  chipWon,
  onOpen,
}: {
  team: Team;
  score?: number | null;
  chipWon?: boolean;
  onOpen: (name: string, crest: string | null) => void;
}) {
  return (
    <button
      type="button"
      className={`team teambtn${score != null ? ' hasscore' : ''}`}
      onClick={() => onOpen(team.name, team.crest)}
    >
      {team.crest ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={team.crest} alt="" loading="lazy" />
      ) : (
        <span className="crest-empty" />
      )}
      <span className={`name${chipWon ? ' name-won' : ''}`}>{team.name}</span>
      <span className="tmeta">
        {team.pos != null && (
          <span className="tpos" title="Puesto en la Liga">
            {team.pos}º
          </span>
        )}
        <FormDots form={team.form} />
      </span>
      {score != null && <span className={`scorechip${chipWon ? ' scorechip-won' : ''}`}>{score}</span>}
    </button>
  );
}

function ResultBadge({ m }: { m: MatchDTO }) {
  const final = m.status === 'FINISHED';
  const real = final ? m.result : m.provisional ? m.liveResult : null;
  if (real == null || m.myPick == null) return null;
  const hit = m.myPick === real;
  if (!final) {
    return (
      <span className={`resultbadge live${hit ? ' hit' : ' miss'}`}>{hit ? 'Vas acertando' : 'Vas fallando'}</span>
    );
  }
  return <span className={`resultbadge${hit ? ' hit' : ' miss'}`}>{hit ? 'Acertaste +1' : 'Fallaste'}</span>;
}


function Consensus({ m }: { m: MatchDTO }) {
  const n = m.picks.length;
  if (!n) return null;
  const count: Record<Pick, number> = { '1': 0, X: 0, '2': 0 };
  for (const c of m.picks) count[c.pick]++;
  const real = m.result ?? (m.provisional ? m.liveResult : null);
  const hits = real ? count[real] : null;
  return (
    <div className="consensus">
      <div className="bar">
        {PICKS.filter((p) => count[p] > 0).map((p) => (
          <span
            key={p}
            className={`cseg${real === p ? (m.result ? ' real' : ' live') : ''}`}
            style={{ flex: count[p] }}
          >
            {p} {Math.round((count[p] / n) * 100)}%
          </span>
        ))}
      </div>
      <span className="chits">
        {hits != null
          ? `${m.provisional ? 'Van' : 'Acertaron'} ${hits} de ${n}`
          : `${n} ${n === 1 ? 'pronóstico' : 'pronósticos'}`}
      </span>
    </div>
  );
}

function PlenoSlip({ m, onSave }: { m: MatchDTO; onSave: (home: number, away: number) => void }) {
  const scoring = useScoring();
  const [home, setHome] = useState(m.myPlenoGuess?.home?.toString() ?? '');
  const [away, setAway] = useState(m.myPlenoGuess?.away?.toString() ?? '');

  useEffect(() => {
    setHome(m.myPlenoGuess?.home?.toString() ?? '');
    setAway(m.myPlenoGuess?.away?.toString() ?? '');
  }, [m.myPlenoGuess?.home, m.myPlenoGuess?.away]);

  function commit() {
    const h = Number(home);
    const a = Number(away);
    if (home === '' || away === '' || !Number.isInteger(h) || !Number.isInteger(a) || h < 0 || a < 0) return;
    if (h === m.myPlenoGuess?.home && a === m.myPlenoGuess?.away) return;
    onSave(h, a);
  }

  if (m.result) {
    const played = m.myPlenoGuess != null;
    const hit = played && m.myPlenoGuess!.home === m.homeScore && m.myPlenoGuess!.away === m.awayScore;
    return (
      <div className={`plenoslip plenoslip-done${played ? (hit ? ' pleno-hit' : ' pleno-miss') : ''}`}>
        <span className="plenolabel">Tu marcador</span>
        <span className="plenoscore">{played ? `${m.myPlenoGuess!.home}-${m.myPlenoGuess!.away}` : 'Sin jugar'}</span>
        {played && <span className="plenopts">{hit ? `+${scoring.pleno}` : '+0'}</span>}
      </div>
    );
  }

  return (
    <div className="plenoslip">
      <span className="plenolabel">Marcador exacto</span>
      <div className="plenoinputs">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={20}
          value={home}
          onChange={(e) => setHome(e.target.value)}
          onBlur={commit}
          disabled={m.locked}
          className="plenoinput"
          aria-label={`Goles de ${m.home.name}`}
        />
        <span className="plenodash">-</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={20}
          value={away}
          onChange={(e) => setAway(e.target.value)}
          onBlur={commit}
          disabled={m.locked}
          className="plenoinput"
          aria-label={`Goles de ${m.away.name}`}
        />
      </div>
    </div>
  );
}

function MatchRow({
  m,
  onPick,
  onSavePleno,
  onOpenTeam,
  onOpenH2H,
  showNames,
  tag,
}: {
  tag?: string; // de dónde es el partido, cuando sale fuera de su jornada
  m: MatchDTO;
  onPick: (m: MatchDTO, p: Pick) => void;
  onSavePleno: (m: MatchDTO, home: number, away: number) => void;
  onOpenTeam: (name: string, crest: string | null) => void;
  onOpenH2H: (home: Team, away: Team) => void;
  showNames: boolean;
}) {
  const openProfile = useProfile();
  return (
    <li className={`match${m.provisional ? ' live' : ''}${m.isPleno ? ' pleno' : ''}`}>
      <div className="when">
        {m.provisional && <i className="livedot" aria-hidden="true" />}
        {whenLabel(m)}
        {tag && <span className="uptag">{tag}</span>}
        {m.isPleno && <span className="plenobadge">Pleno al 15</span>}
        {!m.isPleno && <ResultBadge m={m} />}
      </div>

      <div className="match-info">
        <TeamLine
          team={m.home}
          score={m.started ? m.homeScore : null}
          chipWon={m.result === '1' || (m.provisional && m.liveResult === '1')}
          onOpen={onOpenTeam}
        />
        <button type="button" className="h2htrigger" onClick={() => onOpenH2H(m.home, m.away)}>
          Cara a cara
        </button>
        <TeamLine
          team={m.away}
          score={m.started ? m.awayScore : null}
          chipWon={m.result === '2' || (m.provisional && m.liveResult === '2')}
          onOpen={onOpenTeam}
        />
      </div>

      {m.isPleno ? (
        <PlenoSlip m={m} onSave={(h, a) => onSavePleno(m, h, a)} />
      ) : (
        <div className="slip" role="group" aria-label={`Pronóstico: ${m.home.name} contra ${m.away.name}`}>
          {PICKS.map((p) => {
            const selected = m.myPick === p;
            const real = m.result ?? (m.provisional ? m.liveResult : null);
            const cls = ['box'];
            if (selected) cls.push('sel');
            if (real) {
              if (p === real) cls.push('real');
              if (selected) cls.push(p === real ? (m.provisional ? 'hit-live' : 'hit') : m.provisional ? 'miss-live' : 'miss');
            }
            return (
              <button
                key={p}
                type="button"
                className={cls.join(' ')}
                disabled={m.locked}
                aria-pressed={selected}
                aria-label={pickLabel(p, m)}
                onClick={() => onPick(m, p)}
              >
                {p}
              </button>
            );
          })}
        </div>
      )}

      <Consensus m={m} />

      {m.picks.length > 0 && (() => {
        const real = m.result ?? (m.provisional ? m.liveResult : null);
        const items = m.picks.map((c) => {
          if (m.isPleno) {
            const hit = m.result != null && c.plenoGuess != null && c.plenoGuess.home === m.homeScore && c.plenoGuess.away === m.awayScore;
            return {
              c,
              label: c.plenoGuess ? `${c.plenoGuess.home}-${c.plenoGuess.away}` : '–',
              state: m.result ? (c.plenoGuess ? (hit ? 'hit' : 'miss') : '') : '',
            };
          }
          return { c, label: c.pick as string, state: real ? (c.pick === real ? 'hit' : 'miss') : '' };
        });
        // Vista compacta (por defecto): una fila de fotos con el pronóstico debajo y el aro en verde/rojo según acierto.
        if (!showNames) {
          return (
            <ul className="minis" aria-label="Pronósticos de los jugadores">
              {items.map(({ c, label, state }, i) => (
                <li key={i} className={`mini ${state}`}>
                  <button
                    type="button"
                    className="plink"
                    title={c.name}
                    aria-label={`${c.name}: ${label}. Ver perfil`}
                    onClick={() => openProfile({ id: c.playerId, name: c.name, avatar: c.avatar })}
                  >
                    <Avatar id={c.playerId} name={c.name} v={c.avatar} size={32} />
                    <b>{label}</b>
                  </button>
                </li>
              ))}
            </ul>
          );
        }
        return (
          <ul className="chips" aria-label="Pronósticos de los jugadores">
            {items.map(({ c, label, state }, i) => (
              <li key={i} className={`chip ${state}`}>
                <button
                  type="button"
                  className="plink"
                  aria-label={`Ver perfil de ${c.name}`}
                  onClick={() => openProfile({ id: c.playerId, name: c.name, avatar: c.avatar })}
                >
                  <Avatar id={c.playerId} name={c.name} v={c.avatar} size={28} />
                  {c.name}
                </button>
                <b>{label}</b>
              </li>
            ))}
          </ul>
        );
      })()}
    </li>
  );
}

// Resultado de la jugada de un partido especial: o 1X2 o marcador exacto, con los puntos de la pandilla
function specialOutcome(m: MatchDTO, scoring: ScoringConfig): { label: string; pts: number | null; state: '' | 'hit' | 'miss' } {
  const g = m.myPlenoGuess;
  if (g == null && m.myPick == null) return { label: 'Sin jugar', pts: m.result ? 0 : null, state: '' };
  if (g != null) {
    const hit = m.result != null && g.home === m.homeScore && g.away === m.awayScore;
    return { label: `Marcador ${g.home}-${g.away}`, pts: m.result ? (hit ? scoring.specialExact : 0) : null, state: m.result ? (hit ? 'hit' : 'miss') : '' };
  }
  const hit = m.result != null && m.myPick === m.result;
  return { label: pickLabel(m.myPick as Pick, m), pts: m.result ? (hit ? scoring.specialSign : 0) : null, state: m.result ? (hit ? 'hit' : 'miss') : '' };
}

function SpecialCrest({ team }: { team: { crest: string | null } }) {
  // eslint-disable-next-line @next/next/no-img-element
  return team.crest ? <img src={team.crest} alt="" /> : <span className="crest-empty" />;
}

// Tarjeta del partido especial: se elige UNA jugada: 1X2 o marcador exacto (y entonces no hay 1X2). Los puntos de cada una los define la pandilla.
function SpecialCard({
  m,
  onPick,
  onSavePleno,
  onOpenTeam,
}: {
  m: MatchDTO;
  onPick: (m: MatchDTO, p: Pick) => void;
  onSavePleno: (m: MatchDTO, home: number, away: number) => void;
  onOpenTeam: (name: string, crest: string | null) => void;
}) {
  const openProfile = useProfile();
  const scoring = useScoring();
  const [home, setHome] = useState(m.myPlenoGuess?.home?.toString() ?? '');
  const [away, setAway] = useState(m.myPlenoGuess?.away?.toString() ?? '');
  useEffect(() => {
    setHome(m.myPlenoGuess?.home?.toString() ?? '');
    setAway(m.myPlenoGuess?.away?.toString() ?? '');
  }, [m.myPlenoGuess?.home, m.myPlenoGuess?.away]);

  const exactMode = m.myPlenoGuess != null;
  const signMode = !exactMode && m.myPick != null;
  const out = specialOutcome(m, scoring);
  const kickoff = new Date(m.utcDate);
  const hour = kickoff.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const day = kickoff.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
  const showScore = m.started && m.homeScore != null && m.awayScore != null;

  function commit() {
    const h = Number(home);
    const a = Number(away);
    if (home === '' || away === '' || !Number.isInteger(h) || !Number.isInteger(a) || h < 0 || a < 0) return;
    if (h === m.myPlenoGuess?.home && a === m.myPlenoGuess?.away) return;
    onSavePleno(m, h, a);
  }

  const items = m.picks.map((c) => {
    const label = c.plenoGuess ? `${c.plenoGuess.home}-${c.plenoGuess.away}` : c.pick;
    const hit = c.plenoGuess
      ? c.plenoGuess.home === m.homeScore && c.plenoGuess.away === m.awayScore
      : c.pick === m.result;
    return { c, label, state: m.result ? (hit ? 'hit' : 'miss') : '' };
  });

  return (
    <section className="special" aria-label={`Partido especial: ${m.home.name} contra ${m.away.name}`}>
      <div className="sp-top">
        <span className="sp-badge">Partido especial</span>
      </div>
      <p className="sp-label">
        {/copa del rey/i.test(m.label) && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="sp-comp sp-comp-dark" src="/logos/copa-del-rey-oscuro.png" alt="" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="sp-comp sp-comp-light" src="/logos/copa-del-rey.png" alt="" />
          </>
        )}
        <span>{m.label}</span>
      </p>

      <div className="sp-teams">
        <button type="button" className="sp-team" onClick={() => onOpenTeam(m.home.name, m.home.crest)} aria-label={`Ver ${m.home.name}`}>
          <SpecialCrest team={m.home} />
          <span>{m.home.name}</span>
        </button>
        <div className="sp-mid">
          <div className="sp-vsrow">
            {showScore ? (
              <>
                <span className={`scorechip${m.result === '1' ? ' scorechip-won' : ''}`}>{m.homeScore}</span>
                <span className="sp-vs">-</span>
                <span className={`scorechip${m.result === '2' ? ' scorechip-won' : ''}`}>{m.awayScore}</span>
              </>
            ) : (
              <span className="sp-vs">VS</span>
            )}
          </div>
          <span className="sp-time">
            {m.started ? (
              <small>{whenLabel(m)}</small>
            ) : (
              <>
                <b>{hour}</b>
                <small>{day}</small>
              </>
            )}
          </span>
        </div>
        <button type="button" className="sp-team" onClick={() => onOpenTeam(m.away.name, m.away.crest)} aria-label={`Ver ${m.away.name}`}>
          <SpecialCrest team={m.away} />
          <span>{m.away.name}</span>
        </button>
      </div>

      {m.result ? (
        <div className={`sp-done ${out.state}`}>
          <span>Tu jugada</span>
          <b>{out.label}</b>
          <span className="sp-ptsout">{out.pts != null ? `+${out.pts}` : ''}</span>
        </div>
      ) : m.locked ? (
        <p className="sp-closed">Pronósticos cerrados{out.label !== 'Sin jugar' ? ` · tu jugada: ${out.label}` : ''}</p>
      ) : (
        <>
          <div className={`sp-opt${signMode ? ' on' : ''}`}>
            <div className="sp-opthead">
              <span>Quién gana</span>
              <b className="sp-pts">{ptsText(scoring.specialSign)}</b>
            </div>
            <div className="slip" role="group" aria-label={`Pronóstico 1X2: ${m.home.name} contra ${m.away.name}`}>
              {PICKS.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`box${signMode && m.myPick === p ? ' sel' : ''}`}
                  aria-pressed={signMode && m.myPick === p}
                  aria-label={pickLabel(p, m)}
                  onClick={() => onPick(m, p)}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="sp-or" aria-hidden="true">
            o
          </div>
          <div className={`sp-opt${exactMode ? ' on' : ''}`}>
            <div className="sp-opthead">
              <span>Marcador exacto</span>
              <b className="sp-pts">{ptsText(scoring.specialExact)}</b>
            </div>
            <div className="plenoinputs sp-inputs">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={20}
                value={home}
                onChange={(e) => setHome(e.target.value)}
                onBlur={commit}
                className="plenoinput"
                aria-label={`Goles de ${m.home.name}`}
              />
              <span className="plenodash">-</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={20}
                value={away}
                onChange={(e) => setAway(e.target.value)}
                onBlur={commit}
                className="plenoinput"
                aria-label={`Goles de ${m.away.name}`}
              />
            </div>
          </div>
          <p className="sp-note">Eliges una jugada: si juegas el marcador, no hay 1X2. Cuenta el resultado a los 90 minutos.</p>
        </>
      )}

      {items.length > 0 && (
        <ul className="minis" aria-label="Pronósticos de los jugadores">
          {items.map(({ c, label, state }, i) => (
            <li key={i} className={`mini ${state}`}>
              <button
                type="button"
                className="plink"
                title={c.name}
                aria-label={`${c.name}: ${label}. Ver perfil`}
                onClick={() => openProfile({ id: c.playerId, name: c.name, avatar: c.avatar })}
              >
                <Avatar id={c.playerId} name={c.name} v={c.avatar} size={32} />
                <b>{label}</b>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type SpecialHistoryItem = {
  id: number;
  label: string;
  utcDate: string;
  home: { name: string; crest: string | null };
  away: { name: string; crest: string | null };
  homeScore: number | null;
  awayScore: number | null;
  finished: boolean;
  result: Pick | null;
  plays: { playerId: string; name: string; avatar: number | null; pick: string; plenoGuess: { home: number; away: number } | null; points: number }[];
  noPlay: number;
};

// Historial de partidos especiales terminados: cada uno en una fila compacta; al desplegarla se ve lo que jugó cada uno
function SpecialHistory({ meId }: { meId: string }) {
  const openProfile = useProfile();
  const [items, setItems] = useState<SpecialHistoryItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch('/api/specials', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => (j.error ? setFailed(true) : setItems(j.items)))
      .catch(() => setFailed(true));
  }, []);

  const playLabel = (p: SpecialHistoryItem['plays'][number], it: SpecialHistoryItem) =>
    p.plenoGuess ? `Marcador ${p.plenoGuess.home}-${p.plenoGuess.away}` : p.pick === 'X' ? 'Empate' : `Gana ${p.pick === '1' ? it.home.name : it.away.name}`;

  return (
    <section className="sphist" aria-label="Historial de partidos especiales">
      <h3 className="uphead">Partidos especiales</h3>
      {failed && <p className="muted">No se pudo cargar el historial.</p>}
      {!failed && !items && <p className="muted">Cargando…</p>}
      {items && items.length === 0 && <p className="muted">Todavía no hay ninguno jugado.</p>}
      {items?.map((it) => {
        const mine = it.plays.find((p) => p.playerId === meId);
        return (
          <details key={it.id} className="sph-item">
            <summary>
              <span className="sph-label">
                {it.label} · {new Date(it.utcDate).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
              </span>
              <span className="sph-match">
                <span className="sph-team">
                  <SpecialCrest team={it.home} />
                  {it.home.name}
                </span>
                <b className="sph-score">{it.finished ? `${it.homeScore} - ${it.awayScore}` : 'Sin resultado'}</b>
                <span className="sph-team sph-away">
                  {it.away.name}
                  <SpecialCrest team={it.away} />
                </span>
              </span>
              <span className={`sph-mine${mine && mine.points > 0 ? ' hit' : ''}`}>
                {mine ? (it.finished ? `${playLabel(mine, it)} · +${mine.points}` : playLabel(mine, it)) : 'No jugaste'}
              </span>
            </summary>
            <ul className="sph-plays">
              {it.plays.map((p) => (
                <li key={p.playerId} className={p.points > 0 ? 'hit' : 'miss'}>
                  <button type="button" className="plink" aria-label={`${p.name}. Ver perfil`} onClick={() => openProfile({ id: p.playerId, name: p.name, avatar: p.avatar })}>
                    <Avatar id={p.playerId} name={p.name} v={p.avatar} size={28} />
                    <span>{p.name}</span>
                  </button>
                  <span className="sph-play">{playLabel(p, it)}</span>
                  {it.finished && <b>+{p.points}</b>}
                </li>
              ))}
              {it.noPlay > 0 && <li className="sph-none">{it.noPlay === 1 ? '1 jugador no jugó' : `${it.noPlay} jugadores no jugaron`}</li>}
            </ul>
          </details>
        );
      })}
    </section>
  );
}

// Nombre corto de la fase para la etiqueta del ganador (🏆 Octavos)
const STAGE_SHORT: Record<string, string> = {
  Playoff: 'Playoff',
  'Octavos de final': 'Octavos',
  'Cuartos de final': 'Cuartos',
  Semifinales: 'Semis',
  Final: 'Final',
};

// "Si acabara así": suma a cada jugador los puntos provisionales de los partidos en juego, reordena y calcula
// cuántos puestos subiría o bajaría respecto a la clasificación oficial (delta > 0 = sube).
function projectLive(rows: RankRow[]): RankRow[] {
  const before = (r: RankRow) => 1 + rows.filter((q) => q.points > r.points).length;
  const after = (r: RankRow) => 1 + rows.filter((q) => q.points + q.live > r.points + r.live).length;
  return rows
    .map((r) => ({ ...r, points: r.points + r.live, delta: before(r) - after(r) }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'es'));
}

function Ranking({
  rows,
  meId,
  showDelta,
  crown,
  roundLabel,
  live = false,
  competitions = [],
  specialPlayed = false,
}: {
  rows: RankRow[];
  meId: string;
  showDelta: boolean;
  crown: boolean;
  roundLabel: string;
  live?: boolean; // vista "si acaban así": las filas ya traen los puntos provisionales sumados
  competitions?: CompetitionInfo[]; // para el desglose de la combinada
  specialPlayed?: boolean; // ya hay algún partido especial jugado: se enseña su línea en el desglose
}) {
  const openProfile = useProfile();
  // Al pulsar los puntos de alguien (en la combinada) se despliega de dónde salen
  const [openId, setOpenId] = useState<string | null>(null);
  let pos = 0;
  let prev: number | null = null;
  const topPoints = Math.max(1, ...rows.map((r) => r.points));
  return (
    <ol className="rank">
      {rows.map((r, i) => {
        if (r.points !== prev) {
          pos = i + 1;
          prev = r.points;
        }
        // El % es sobre lo que ESTE jugador podía sacar según sus propios pronósticos,
        // no sobre el total de partidos de la competición (si no, no cuadra si alguien
        // se ha saltado algún pronóstico o empezó a jugar más tarde).
        const pct = !live && r.maxPts > 0 ? Math.round((r.points / r.maxPts) * 100) : null;
        const barWidth = (r.points / topPoints) * 100;
        return (
          // Oro, plata y bronce para el podio (los empatados comparten color); el resto, un tono neutro
          <li key={r.playerId} className={`${pos <= 3 ? `m${pos}` : 'mn'}${r.playerId === meId ? ' me' : ''}`}>
            <span
              className="rankbar"
              style={{ width: `${barWidth}%` }}
              aria-hidden="true"
            />
            <span className="pos">{pos}</span>
            <span className="who">
              <button
                type="button"
                className="plink"
                aria-label={`Ver perfil de ${r.name}`}
                onClick={() => openProfile({ id: r.playerId, name: r.name, avatar: r.avatar })}
              >
                <Avatar id={r.playerId} name={r.name} v={r.avatar} size={52} />
                <span className="whotxt">
                  <span className="whoname">{r.name}</span>
                  {r.playerId === meId && <span className="metag">tú</span>}
                  {crown && pos === 1 && r.points > 0 && (
                    <span className="badge" title="Ganó la jornada" aria-label="Ganó la jornada">
                      🏆 {roundLabel}
                    </span>
                  )}
                </span>
              </button>
            </span>
            <span className="delta">
              {showDelta && r.delta > 0 && <span className="up">▲{r.delta}</span>}
              {showDelta && r.delta < 0 && <span className="down">▼{-r.delta}</span>}
            </span>
            <span className="pctpts">
              {live && r.live > 0 ? <span className="livegain" title="Puntos provisionales de los partidos en juego">+{r.live}</span> : pct != null ? `${pct}%` : ''}
            </span>
            <span className="pts">
              {r.byComp ? (
                <button
                  type="button"
                  className="ptsbtn"
                  aria-expanded={openId === r.playerId}
                  aria-label={`Desglose de los ${r.points} puntos de ${r.name}`}
                  onClick={() => setOpenId(openId === r.playerId ? null : r.playerId)}
                >
                  {r.points}
                  <i className="caret" aria-hidden="true" />
                </button>
              ) : (
                r.points
              )}
            </span>
            {r.byComp && openId === r.playerId && (
              <div className="breakdown" role="group" aria-label={`Puntos de ${r.name} por competición`}>
                {competitions.map((c) => (
                  <div key={c.code} className="bk">
                    <CompLogo code={c.code} size={20} />
                    <span>{c.name}</span>
                    <b>{r.byComp?.[c.code] ?? 0}</b>
                  </div>
                ))}
                {specialPlayed && (
                  <div className="bk">
                    <span className="bk-star" aria-hidden="true">
                      ★
                    </span>
                    <span>Partidos especiales</span>
                    <b>{r.byComp?.ESP ?? 0}</b>
                  </div>
                )}
                {live && r.live > 0 && (
                  <div className="bk">
                    <i className="livedot" aria-hidden="true" />
                    <span>Partidos en juego</span>
                    <b>+{r.live}</b>
                  </div>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function PinPanel({ onClose }: { onClose: () => void }) {
  const [pin, setPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch('/api/account', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pin, newPin }),
    });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      setMsg({ ok: true, text: 'PIN cambiado.' });
      setPin('');
      setNewPin('');
    } else {
      setMsg({ ok: false, text: json.error ?? 'No se pudo cambiar el PIN.' });
    }
  }

  return (
    <form className="pinpanel" onSubmit={submit}>
      <div className="field">
        <label htmlFor="pin-old">PIN actual</label>
        <PinInput id="pin-old" value={pin} onChange={setPin} autoComplete="current-password" />
      </div>
      <div className="field">
        <label htmlFor="pin-new">PIN nuevo (4 a 6 números)</label>
        <PinInput id="pin-new" value={newPin} onChange={setNewPin} pattern="\d{4,6}" autoComplete="new-password" />
      </div>
      {msg && (
        <p className={msg.ok ? 'okmsg' : 'notice'} role="status">
          {msg.text}
        </p>
      )}
      <div className="row">
        <button className="primary" type="submit" disabled={busy}>
          Guardar PIN
        </button>
        <button className="link" type="button" onClick={onClose}>
          Cerrar
        </button>
      </div>
    </form>
  );
}

export default function Quiniela() {
  const router = useRouter();
  const cache = useRef(new Map<string, StateDTO>());
  const [data, setData] = useState<StateDTO | null>(null);
  const [statsVersion, setStatsVersion] = useState(0);
  // Vacío = automático: el servidor elige la competición con el partido más próximo
  const [competition, setCompetition] = useState('');
  const resolved = useRef<string | null>(null);
  const [md, setMd] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<TabKey>('pronosticos');
  // Pronósticos de los demás: fila compacta de fotos (por defecto) o chips con nombre. Se recuerda en el dispositivo.
  const [showNames, setShowNames] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem('quiniela:chips-nombres') === '1') setShowNames(true);
    } catch {}
  }, []);
  const toggleNames = () => {
    const next = !showNames;
    setShowNames(next);
    try {
      localStorage.setItem('quiniela:chips-nombres', next ? '1' : '0');
    } catch {}
  };
  // Pestañas accesibles (patrón WAI-ARIA): flechas, Inicio y Fin mueven el foco y activan la pestaña.
  const tabRefs = useRef<Partial<Record<TabKey, HTMLButtonElement | null>>>({});
  const onTabKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex((t) => t.key === tab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const key = TABS[next].key;
    setTab(key);
    tabRefs.current[key]?.focus();
  };
  // Estadísticas se queda montada (oculta) una vez abierta: al volver conserva la subpestaña (Grupo, Equipos…),
  // el filtro y el orden donde estaban, en vez de empezar siempre en Jugadores.
  const [statsSeen, setStatsSeen] = useState(false);
  useEffect(() => {
    if (tab === 'estadisticas') setStatsSeen(true);
  }, [tab]);
  const [scope, setScope] = useState<'jornada' | 'general' | 'combinada'>('jornada');
  // La clasificación en directo se ofrece sola cuando hay partidos en juego; esto recuerda si se ha apagado
  const [liveOff, setLiveOff] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // Solo un panel abierto a la vez (los abre el menú de usuario)
  const [panel, setPanel] = useState<'pin' | 'notify' | 'admin' | 'profile' | 'league' | 'invite' | null>(null);
  const [menuKey, setMenuKey] = useState(0);
  const [profile, setProfile] = useState<ProfileTarget | null>(null);
  const [showTrophies, setShowTrophies] = useState(false);
  const openProfile = useCallback((t: ProfileTarget) => setProfile(t), []);
  const showPin = panel === 'pin';
  const showNotify = panel === 'notify';
  const showAdmin = panel === 'admin';
  const showProfile = panel === 'profile';
  const showLeague = panel === 'league';
  const showInvite = panel === 'invite';
  const openPanel = (p: NonNullable<typeof panel>) => setPanel((cur) => (cur === p ? null : p));
  // Pulsar la foto o el nombre del menú abre el perfil (sin cerrarlo si ya estaba abierto) y va directo a eso
  const [profileFocus, setProfileFocus] = useState<ProfileFocus | null>(null);
  const editProfile = (target?: 'photo' | 'name') => {
    setProfileFocus(target ? { target, n: Date.now() } : null);
    setPanel(target ? 'profile' : (cur) => (cur === 'profile' ? null : 'profile'));
  };

  // Un submenú abierto (perfil, añadir liga, avisos, PIN, admin) se cierra al tocar en cualquier sitio de fuera.
  // Se usa el final del toque (no el inicio) para que desplazarse por la página no lo cierre.
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!panel) return;
    const openedAt = performance.now(); // ignora el propio toque que lo abrió
    let startedOutside = false;
    const outside = (t: EventTarget | null) => !!panelRef.current && !panelRef.current.contains(t as Node);
    const down = (e: PointerEvent) => {
      startedOutside = e.timeStamp > openedAt && outside(e.target);
    };
    const up = (e: PointerEvent) => {
      if (startedOutside && e.timeStamp > openedAt && outside(e.target)) setPanel(null);
      startedOutside = false;
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setPanel(null);
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('keydown', key);
    };
  }, [panel]);
  const [showSeason, setShowSeason] = useState(false);
  const season = useSeasonBrief(data?.me.id ?? null);
  const [showArchive, setShowArchive] = useState(false);
  const [showSpecials, setShowSpecials] = useState(false);
  const [showSpecialsHere, setShowSpecialsHere] = useState(false); // historial de especiales desde Pronósticos
  const [teamStack, setTeamStack] = useState<{ name: string; crest: string | null }[]>([]);
  const openTeamModal = (name: string, crest: string | null) => setTeamStack([{ name, crest }]);
  const [h2h, setH2h] = useState<{ a: Team; b: Team } | null>(null);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  // Qué jornada se está mostrando de verdad (para saber cuándo poner el esqueleto al cambiar de jornada)
  const [shownKey, setShownKey] = useState('');
  const cacheAt = useRef(new Map<string, number>());
  const inflight = useRef(new Map<string, Promise<StateDTO | null>>());

  const keyOf = (comp: string, matchday: number | null) => `${comp}:${matchday ?? 'current'}`;

  const fetchState = useCallback(
    async (comp: string, matchday: number | null): Promise<StateDTO | null> => {
      const params = new URLSearchParams();
      if (comp) params.set('competition', comp);
      if (matchday) params.set('matchday', String(matchday));
      const qs = params.size ? `?${params}` : '';
      const res = await fetch(`/api/state${qs}`, { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/login');
        return null;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Error desconocido');
      }
      return (await res.json()) as StateDTO;
    },
    [router]
  );

  // Si ya hay una petición igual en curso, se comparte en vez de lanzar otra
  const fetchShared = useCallback(
    (comp: string, matchday: number | null) => {
      const k = keyOf(comp, matchday);
      const running = inflight.current.get(k);
      if (running) return running;
      const p = fetchState(comp, matchday).finally(() => inflight.current.delete(k));
      inflight.current.set(k, p);
      return p;
    },
    [fetchState]
  );

  // Precarga de una jornada vecina, solo cuando el usuario está a punto de pulsar la flecha
  const prefetch = useCallback(
    (comp: string, md: number | null) => {
      if (md == null) return;
      const k = keyOf(comp, md);
      if (cache.current.has(k) || inflight.current.has(k)) return;
      fetchShared(comp, md)
        .then((s) => {
          if (!s) return;
          cache.current.set(k, s);
          cacheAt.current.set(k, Date.now());
        })
        .catch(() => {});
    },
    [fetchShared]
  );

  const load = useCallback(
    async (comp: string, matchday: number | null) => {
      const key = keyOf(comp, matchday);
      // La primera carga ya dejó los datos en pantalla al descubrir la competición: no repetirla
      if (resolved.current === key) {
        resolved.current = null;
        return;
      }
      const cached = cache.current.get(key);
      if (cached) {
        setData(cached);
        setShownKey(key);
        setError(null);
        // Datos de hace pocos segundos (por ejemplo, recién precargados): no se piden otra vez
        if (Date.now() - (cacheAt.current.get(key) ?? 0) < 15_000) return;
      } else {
        setLoading(true);
      }
      try {
        const fresh = await fetchShared(comp, matchday);
        if (!fresh) return;
        if (!comp) {
          // Apertura de la app: el servidor ha elegido la competición
          comp = fresh.competition;
          resolved.current = keyOf(comp, null);
          setCompetition(comp);
        }
        const k = keyOf(comp, matchday);
        cache.current.set(k, fresh);
        cacheAt.current.set(k, Date.now());
        setData(fresh);
        setStatsVersion((v) => v + 1);
        setShownKey(k);
        setError(null);
      } catch (e) {
        if (!cached) setError(e instanceof Error && e.message ? e.message : 'No se pudo cargar la jornada. Reintentando en un minuto.');
      } finally {
        setLoading(false);
      }
    },
    [fetchShared]
  );

  useEffect(() => {
    load(competition, md);
  }, [competition, md, load]);

  // Refresco automático: cada 20 s si hay algo en juego, cada 5 min en una jornada ya cerrada y cada
  // minuto en el resto. Al volver a la pestaña se actualiza al momento (si los datos tienen más de 15 s).
  const anyLive = !!data?.jornadaLive || (data?.live?.combinada ?? 0) > 0;
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) load(competition, md);
    };
    const t = setInterval(refresh, anyLive ? 20_000 : data?.jornadaComplete ? 300_000 : 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [competition, md, load, anyLive, data?.jornadaComplete]);

  // Avisa a la intro de estadio (Intro.tsx) de la jornada y del próximo partido, para su boleto
  useEffect(() => {
    if (!data) return;
    const t = Date.now();
    const upcoming = [...data.matches, ...(data.specials ?? []), ...(data.upcoming ?? [])]
      .filter((m) => new Date(m.utcDate).getTime() > t)
      .sort((x, y) => new Date(x.utcDate).getTime() - new Date(y.utcDate).getTime())[0];
    const detail = {
      season: data.season,
      matchday: data.currentMatchday,
      live: data.liveCount,
      next: upcoming
        ? {
            at: new Date(upcoming.utcDate).getTime(),
            home: { name: upcoming.home.name, crest: upcoming.home.crest },
            away: { name: upcoming.away.name, crest: upcoming.away.crest },
          }
        : null,
    };
    (window as unknown as { __quinielaIntro?: typeof detail }).__quinielaIntro = detail;
    window.dispatchEvent(new CustomEvent('quiniela:intro-data', { detail }));
  }, [data]);

  // Reloj para las cuentas atrás
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  function changeCompetition(next: string) {
    if (next === competition) return;
    setCompetition(next);
    setMd(null);
    setScope('jornada');
  }

  // Pulsar la casilla ya marcada quita el pronóstico
  async function choose(m: MatchDTO, pick: Pick) {
    if (m.locked || !data) return;
    // En un partido especial, si ya juegas el marcador, tocar un 1/X/2 cambia a 1X2 (no quita el pronóstico)
    const sameSign = m.myPick === pick && !(m.isSpecial && m.myPlenoGuess != null);
    const next: Pick | null = sameSign ? null : pick;
    const updated = patchMatch(data, m.id, m.isSpecial ? { myPick: next, myPlenoGuess: null } : { myPick: next });
    setData(updated);
    cache.current.set(keyOf(competition, md), updated);
    const res = await fetch('/api/predict', {
      method: next ? 'POST' : 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(next ? { matchId: m.id, pick: next } : { matchId: m.id }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json.error ?? 'No se pudo guardar el pronóstico.');
      cache.current.delete(keyOf(competition, md));
      load(competition, md);
    } else {
      setError(null);
    }
  }

  async function savePleno(m: MatchDTO, home: number, away: number) {
    if (m.locked || !data) return;
    const updated = patchMatch(
      data,
      m.id,
      m.isSpecial
        ? { myPlenoGuess: { home, away }, myPick: home > away ? '1' : home < away ? '2' : 'X' }
        : { myPlenoGuess: { home, away } }
    );
    setData(updated);
    cache.current.set(keyOf(competition, md), updated);
    const res = await fetch('/api/predict', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ matchId: m.id, plenoHome: home, plenoAway: away }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json.error ?? 'No se pudo guardar el marcador.');
      cache.current.delete(keyOf(competition, md));
      load(competition, md);
    } else {
      setError(null);
    }
  }

  async function logout() {
    clearCache(); // no dejar datos de esta persona en memoria
    // Al salir, este dispositivo deja de recibir los avisos de este jugador
    try {
      const endpoint = await unsubscribeBrowser();
      if (endpoint) {
        await fetch('/api/push', {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ endpoint }),
        });
      }
    } catch {
      /* no bloquea la salida */
    }
    // Sale de esta liga; si hay otra guardada en el dispositivo, entra en ella sin pedir nada
    const res = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'leave' }),
    }).catch(() => null);
    const out = await res?.json().catch(() => ({}));
    if (out?.switched) {
      window.location.reload();
      return;
    }
    router.replace('/login');
    router.refresh();
  }

  function refreshNow() {
    // Tras un cambio (foto, nombre, pronóstico editado por el admin...) lo guardado en memoria ya no vale
    clearCache(`stats:${data?.me.id ?? ''}`);
    setStatsVersion((v) => v + 1);
    cache.current.delete(keyOf(competition, md));
    cacheAt.current.delete(keyOf(competition, md));
    load(competition, md);
  }

  if (!data) {
    if (error) {
      return (
        <main className="wrap">
          <p className="muted">{error}</p>
        </main>
      );
    }
    return <AppSkeleton />;
  }

  const idx = data.matchdays.indexOf(data.matchday);
  const prevMd = idx > 0 ? data.matchdays[idx - 1] : null;
  const nextMd = idx >= 0 && idx < data.matchdays.length - 1 ? data.matchdays[idx + 1] : null;
  // Al acercar el dedo o el ratón a una flecha ya se empieza a traer esa jornada
  const hint = (n: number | null) => ({
    onPointerEnter: () => prefetch(competition, n),
    onPointerDown: () => prefetch(competition, n),
    onFocus: () => prefetch(competition, n),
  });
  // Solo hay esqueleto si lo que se pide no es lo que se está mostrando (no al refrescar la misma jornada)
  const showSk = loading && shownKey !== keyOf(competition, md) && tab !== 'estadisticas';
  const seasonLabel = `${String(data.season).slice(2)}/${String(data.season + 1).slice(2)}`;
  const myPoints = data.rankingJornada.find((r) => r.playerId === data.me.id)?.points ?? 0;

  const open = data.matches.filter((m) => !m.locked);
  const missing = open.filter((m) => !m.myPick).length;
  const nextClose = open.length
    ? Math.min(...open.map((m) => new Date(m.utcDate).getTime())) - now
    : null;

  const rankRows =
    scope === 'jornada' ? data.rankingJornada : scope === 'general' ? data.rankingGeneral : data.rankingCombinada;
  // "J11" en jornadas normales; en eliminatorias, el nombre corto de la fase
  const roundLabel = data.matchday >= 100 ? STAGE_SHORT[data.stageLabel ?? ''] ?? data.stageLabel ?? '' : `J${data.matchday}`;
  const liveN = data.live ? data.live[scope === 'jornada' ? 'jornada' : scope === 'general' ? 'general' : 'combinada'] : 0;
  const showLive = liveN > 0 && !liveOff;
  const shownRows = showLive ? projectLive(rankRows) : rankRows;

  async function shareRanking() {
    if (!data) return;
    const compInfo = data.competitions.find((c) => c.code === data.competition);
    const compLabel = compInfo?.short ?? '';
    const title =
      scope === 'jornada'
        ? `Quiniela ${compLabel} ${seasonLabel}, jornada ${data.matchday}`
        : scope === 'general'
          ? `Quiniela ${compLabel} ${seasonLabel}, clasificación general`
          : `Quiniela ${seasonLabel}, clasificación combinada`;
    // Se comparte lo que se está viendo (incluida la clasificación "si acaban así")
    let pos = 0;
    let prev: number | null = null;
    const ranked = shownRows.map((r, i) => {
      if (r.points !== prev) {
        pos = i + 1;
        prev = r.points;
      }
      return { r, pos };
    });
    const text = `${title}${showLive ? ' (en directo)' : ''}\n${ranked.map(({ r, pos: p }) => `${p}. ${r.name}: ${r.points}`).join('\n')}`;

    const LOGOS: Record<string, string> = { PD: '/logos/laliga.png', CL: '/logos/champions.png' };
    const logos = (scope === 'combinada' ? data.competitions : compInfo ? [compInfo] : []).map((c) => LOGOS[c.code]).filter(Boolean);
    const showDeltaImg = scope === 'general' || showLive;
    const winnerCrown = scope === 'jornada' && data.jornadaComplete && !showLive;
    const dateLabel = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    const imgOpts = {
      title: scope === 'combinada' ? `Quiniela ${seasonLabel}` : `Quiniela ${compLabel} ${seasonLabel}`,
      subtitle:
        scope === 'jornada'
          ? data.matchday >= 100
            ? data.stageLabel ?? `Jornada ${data.matchday}`
            : `Jornada ${data.matchday}`
          : scope === 'general'
            ? 'Clasificación general'
            : 'Clasificación combinada',
      badge: showLive ? 'En directo · si acaban así' : undefined,
      logos,
      dateLabel: dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1),
      rows: ranked.map(({ r, pos: p }) => ({
        id: r.playerId,
        name: r.name,
        avatar: r.avatar,
        points: r.points,
        pos: p,
        delta: showDeltaImg && r.delta !== 0 ? r.delta : null,
        live: showLive ? r.live : 0,
        crown: winnerCrown && p === 1 && r.points > 0,
      })),
    };
    const fileName = `quiniela-${scope}${scope === 'jornada' ? `-${data.matchday}` : ''}.png`;

    let blob: Blob | null = null;
    const download = (b: Blob) => {
      const url = URL.createObjectURL(b);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    };
    const done = (msg: string) => {
      setShareMsg(msg);
      setTimeout(() => setShareMsg(null), 7000);
    };

    setShareMsg('Creando la imagen…');
    try {
      const { renderRankingImage } = await import('@/lib/shareImage');
      const canShareFiles = (() => {
        try {
          return typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'q.png', { type: 'image/png' })] });
        } catch {
          return false;
        }
      })();
      if (canShareFiles) {
        // Móvil: se abre el menú de compartir del sistema (WhatsApp, etc.) con la imagen adjunta
        blob = await renderRankingImage(imgOpts);
        await navigator.share({ files: [new File([blob], fileName, { type: 'image/png' })], title });
        setShareMsg(null);
      } else if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        // Ordenador: la imagen queda en el portapapeles lista para pegar (Ctrl+V)
        const pending = renderRankingImage(imgOpts).then((b) => (blob = b));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pending })]);
        done('Imagen copiada. Ya puedes pegarla en el grupo.');
      } else {
        blob = await renderRankingImage(imgOpts);
        download(blob);
        done('Imagen descargada. Ya puedes enviarla al grupo.');
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        setShareMsg(null); // el usuario cerró el menú de compartir
        return;
      }
      try {
        if (blob) {
          download(blob);
          done('Imagen descargada. Ya puedes enviarla al grupo.');
        } else {
          await navigator.clipboard.writeText(text);
          done('No pude crear la imagen; he copiado el texto.');
        }
      } catch {
        done('No se pudo compartir ahora mismo.');
      }
    }
  }

  return (
    <ProfileCtx.Provider value={openProfile}>
    <ScoringCtx.Provider value={data.scoring ?? DEFAULT_SCORING}>
    <main className="wrap">
      <header className="top">
        <Brand>Quiniela {seasonLabel}</Brand>
        <UserMenu
          me={data.me}
          refreshKey={menuKey}
          onProfile={editProfile}
          onTrophies={() => setShowTrophies(true)}
          onNotify={() => openPanel('notify')}
          onPin={() => openPanel('pin')}
          onAdmin={() => openPanel('admin')}
          onAddLeague={() => openPanel('league')}
          onInvite={() => openPanel('invite')}
          onLeave={logout}
        />
      </header>

      <div className="comprow">
        <div className="seg complist" role="group" aria-label="Competición">
          {data.competitions.map((c) => (
            <button
              key={c.code}
              type="button"
              aria-pressed={competition === c.code}
              onClick={() => changeCompetition(c.code)}
            >
              <CompLogo code={c.code} />
              {c.short}
            </button>
          ))}
        </div>
        <SeasonChip brief={season.brief} now={now} onOpen={() => setShowSeason(true)} />
      </div>

      <div ref={panelRef}>
      {showProfile && (
        <ProfilePanel
          me={data.me}
          focus={profileFocus}
          version={data.finishedTotal}
          onClose={() => setPanel(null)}
          onSaved={() => {
            setMenuKey((k) => k + 1);
            refreshNow();
          }}
        />
      )}
      {showLeague && <LoginForm embedded onDone={() => window.location.reload()} />}
      {showInvite && <InvitePanel onClose={() => setPanel(null)} />}
      {showNotify && <NotifyPanel onClose={() => setPanel(null)} />}
      {showPin && <PinPanel onClose={() => setPanel(null)} />}
      {showAdmin && (
        <AdminPanel
          competition={competition}
          matchday={data.matchday}
          matches={data.matches}
          meId={data.me.id}
          superAdmin={!!data.me.superAdmin}
          onClose={() => setPanel(null)}
          onChanged={refreshNow}
        />
      )}
      </div>
      {teamStack.length > 0 && (
        <TeamModal
          team={teamStack[teamStack.length - 1]}
          competition={competition}
          onClose={() => setTeamStack([])}
          onNavigate={(name, crest) => setTeamStack((s) => [...s, { name, crest }])}
          onBack={teamStack.length > 1 ? () => setTeamStack((s) => s.slice(0, -1)) : undefined}
        />
      )}
      {h2h && (
        <H2HModal
          teamA={h2h.a.name}
          teamB={h2h.b.name}
          crestA={h2h.a.crest}
          crestB={h2h.b.crest}
          onClose={() => setH2h(null)}
        />
      )}

      <section className="jornada" aria-label="Jornada">
        <button
          type="button"
          className="arrow"
          disabled={prevMd == null}
          {...hint(prevMd)}
          onClick={() => prevMd != null && setMd(prevMd)}
          aria-label="Jornada anterior"
        >
          ‹
        </button>
        <div className="jtitle">
          <span className="jlabel">Jornada</span>
          <span className="jnum">{data.matchday}</span>
          <span className="jcaret" aria-hidden="true">
            ▾
          </span>
          <select
            className="jselect"
            aria-label="Ir a la jornada"
            value={data.matchday}
            onChange={(e) => setMd(Number(e.target.value))}
          >
            {data.matchdays.map((n) => (
              <option key={n} value={n}>
                Jornada {n}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="arrow"
          disabled={nextMd == null}
          {...hint(nextMd)}
          onClick={() => nextMd != null && setMd(nextMd)}
          aria-label="Jornada siguiente"
        >
          ›
        </button>
      </section>
      {data.stageLabel && <p className="stagelabel">{data.stageLabel}</p>}

      <p className="progress">
        {data.finished} de {data.matches.length} partidos jugados
        {data.finished > 0 && `. Llevas ${myPoints} ${myPoints === 1 ? 'punto' : 'puntos'}`}
        {data.matchday !== data.currentMatchday && (
          <>
            {' '}
            <button type="button" className="link" onClick={() => setMd(null)}>
              Ir a la jornada actual
            </button>
          </>
        )}
      </p>

      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {data.syncNotice && data.syncNotice.length > 0 && (
        <p className="notice" role="alert">
          No se ha podido traer datos de: {data.syncNotice.join(' · ')}
        </p>
      )}

      <div className="tabs" role="tablist" aria-label="Secciones" onKeyDown={onTabKeyDown}>
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            ref={(el) => {
              tabRefs.current[key] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${key}`}
            className="tab"
            aria-selected={tab === key}
            aria-controls={`panel-${key}`}
            tabIndex={tab === key ? 0 : -1}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className={`fadebox${loading ? ' loading' : ''}${showSk ? ' showsk' : ''}`}>
        {showSk && (tab === 'clasificacion' ? <RankingSkeleton /> : <MatchesSkeleton />)}
        <div role="tabpanel" id="panel-pronosticos" aria-labelledby="tab-pronosticos" className="tabpanel" tabIndex={0} hidden={tab !== 'pronosticos'}>
        {tab === 'pronosticos' && (
          <>
            {(data.specials ?? []).map((sm) => (
              <SpecialCard key={sm.id} m={sm} onPick={choose} onSavePleno={savePleno} onOpenTeam={openTeamModal} />
            ))}
            {(data.specials ?? []).length > 0 && (data.specialPast ?? data.specialFinished ?? 0) > 0 && (
              <div className="sp-prev">
                <button type="button" className="link" aria-expanded={showSpecialsHere} onClick={() => setShowSpecialsHere((v) => !v)}>
                  {showSpecialsHere ? 'Ocultar partidos especiales anteriores' : 'Ver partidos especiales anteriores'}
                </button>
              </div>
            )}
            {showSpecialsHere && <SpecialHistory meId={data.me.id} />}
            {data.matchday === data.currentMatchday && (data.upcoming ?? []).length > 0 && (
              <section className="upcoming" aria-label="Próximos partidos">
                <h3 className="uphead">Próximos partidos</h3>
                <p className="muted upnote">Son de otra jornada y se juegan en estas fechas.</p>
                <ul className="matches">
                  {(data.upcoming ?? []).map((m) => (
                    <MatchRow key={m.id} m={m} tag={m.label} showNames={showNames} onPick={choose} onSavePleno={savePleno} onOpenTeam={openTeamModal} onOpenH2H={(a, b) => setH2h({ a, b })} />
                  ))}
                </ul>
              </section>
            )}
          {data.matches.length ? (
            <>
              {open.length > 0 && (
                <p className={`reminder${missing ? ' warn' : ''}`}>
                  {missing
                    ? `Te faltan ${missing} ${missing === 1 ? 'partido' : 'partidos'} por rellenar.`
                    : 'Tienes todos los pronósticos puestos.'}{' '}
                  {nextClose != null && `Próximo cierre ${untilLabel(Math.max(0, nextClose))}.`}
                </p>
              )}
              {data.matches.some((m) => m.picks.length > 0) && (
                <div className="matches-tools">
                  <button type="button" className="link chipstoggle" aria-pressed={showNames} onClick={toggleNames}>
                    Mostrar nombres
                  </button>
                </div>
              )}
              <ul className="matches">
                {data.matches.map((m) => (
                  <MatchRow key={m.id} m={m} showNames={showNames} onPick={choose} onSavePleno={savePleno} onOpenTeam={openTeamModal} onOpenH2H={(a, b) => setH2h({ a, b })} />
                ))}
              </ul>
            </>
          ) : (
            <p className="muted empty">Aún no hay partidos cargados para esta jornada.</p>
          )}
          </>
        )}
        </div>

        <div role="tabpanel" id="panel-clasificacion" aria-labelledby="tab-clasificacion" className="tabpanel" tabIndex={0} hidden={tab !== 'clasificacion'}>
        {tab === 'clasificacion' && (
          <>
            <div className="seg seg-fit" role="group" aria-label="Tipo de clasificación">
              <button type="button" aria-pressed={scope === 'jornada'} onClick={() => setScope('jornada')}>
                {data.matchday >= 100 ? roundLabel : `Jornada ${data.matchday}`}
              </button>
              <button type="button" aria-pressed={scope === 'general'} onClick={() => setScope('general')}>
                <CompLogo code={data.competition} />
                {data.competitions.find((c) => c.code === data.competition)?.short}
              </button>
              <button
                type="button"
                className="rk-both"
                aria-pressed={scope === 'combinada'}
                aria-label={data.competitions.map((c) => c.short).join(' + ')}
                title={data.competitions.map((c) => c.short).join(' + ')}
                onClick={() => setScope('combinada')}
              >
                {data.competitions.map((c, k) => (
                  <span key={c.code} className="rk-comp">
                    {k > 0 && <b aria-hidden="true">+</b>}
                    <CompLogo code={c.code} />
                  </span>
                ))}
              </button>
            </div>
            {liveN > 0 && (
              <button
                type="button"
                className={`livebar${showLive ? ' on' : ''}`}
                aria-pressed={showLive}
                onClick={() => setLiveOff((v) => !v)}
              >
                <span className="livedot" aria-hidden="true" />
                <span className="livetxt">
                  <b>{liveN === 1 ? '1 partido en juego' : `${liveN} partidos en juego`}</b>
                  <small>{showLive ? 'Clasificación si acaban así' : 'Toca para ver cómo quedaría si acaban así'}</small>
                </span>
                <span className="liveswitch" aria-hidden="true">
                  <i />
                </span>
              </button>
            )}
            <Ranking
              rows={shownRows}
              meId={data.me.id}
              showDelta={scope === 'general' || showLive}
              crown={scope === 'jornada' && data.jornadaComplete && !showLive}
              roundLabel={roundLabel}
              live={showLive}
              competitions={data.competitions}
              specialPlayed={(data.specialFinished ?? 0) > 0}
            />
            <div className="share">
              <button type="button" className="link" onClick={shareRanking}>
                Compartir clasificación
              </button>
              {shareMsg && <span className="muted"> {shareMsg}</span>}
              {' · '}
              <button type="button" className="link" onClick={() => setShowArchive((v) => !v)}>
                Archivo de temporadas
              </button>
              {(data.specialPast ?? data.specialFinished ?? 0) > 0 && (
                <>
                  {' · '}
                  <button type="button" className="link" aria-expanded={showSpecials} onClick={() => setShowSpecials((v) => !v)}>
                    Partidos especiales
                  </button>
                </>
              )}
            </div>
            {showArchive && <Archive competition={competition} />}
            {showSpecials && <SpecialHistory meId={data.me.id} />}
          </>
        )}
        </div>

        <div role="tabpanel" id="panel-estadisticas" aria-labelledby="tab-estadisticas" className="tabpanel" tabIndex={0} hidden={tab !== 'estadisticas'}>
        {(tab === 'estadisticas' || statsSeen) && (
          <Stats meId={data.me.id} competition={competition} version={statsVersion} onTeamClick={openTeamModal} />
        )}
        </div>
      </div>

      {showSeason && (
        <SeasonPicks
          onClose={() => setShowSeason(false)}
          onChanged={season.refresh}
        />
      )}

      {showTrophies && (
        <TrophyModal
          playerId={data.me.id}
          name={data.me.name}
          avatar={data.me.avatar}
          meId={data.me.id}
          version={data.finishedTotal}
          onClose={() => setShowTrophies(false)}
        />
      )}

      {profile && (
        <PlayerProfileModal
          target={profile}
          meId={data.me.id}
          group={data.me.group}
          version={data.finishedTotal}
          onClose={() => setProfile(null)}
          onEdit={() => {
            setProfile(null);
            setPanel('profile');
          }}
        />
      )}
    </main>
    </ScoringCtx.Provider>
    </ProfileCtx.Provider>
  );
}
