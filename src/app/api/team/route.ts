import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/session';
import { currentSeason } from '@/lib/season';
import { fetchAll } from '@/lib/paging';
import { MatchLite, normalizeTeamName, teamHistory, teamRecord } from '@/lib/league';
import { COMPETITIONS, SPECIAL_COMPETITION, SPECIAL_NAME, isCompetitionCode } from '@/lib/competitions';

export const dynamic = 'force-dynamic';

const COLS =
  'id,competition,season,matchday,stage,utc_date,status,home_name,away_name,home_crest,away_crest,home_score,away_score';

const CANCELLED = ['CANCELLED', 'CANCELED'];

// Historial de un equipo esta temporada, para el panel que se abre al pinchar en él.
// Las temporadas anteriores solo se muestran en el "Cara a cara" entre dos equipos, no aquí.
//
// Va separado por competición (`groups`): La Liga, Champions y Partidos especiales (competición ESP: Copa del Rey…,
// también los que ya se han ocultado de Pronósticos), cada una con su propio balance. Solo salen las
// competiciones en las que el equipo ha jugado (el Real Ávila solo tiene Partidos especiales).
// Si ha jugado en más de una, se añade al principio el grupo "Todo" (code ALL) con todos los partidos juntos.
// `matches` y `record` (la competición pedida + los especiales) se mantienen por compatibilidad.
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

  const name = req.nextUrl.searchParams.get('name');
  if (!name) return NextResponse.json({ error: 'Falta el equipo.' }, { status: 400 });
  const competition = isCompetitionCode(req.nextUrl.searchParams.get('competition'))
    ? req.nextUrl.searchParams.get('competition')!
    : 'PD';

  const supabase = db();
  const codes = [...COMPETITIONS.map((c) => c.code), SPECIAL_COMPETITION];
  const all = await fetchAll<MatchLite>((from, to) =>
    supabase.from('matches').select(COLS).in('competition', codes).eq('season', currentSeason()).range(from, to)
  );
  // Se compara por nombre normalizado por si esta temporada trae el nombre escrito distinto
  // a como se guardó en el backfill (no debería pasar dentro de la misma temporada, pero es
  // la misma comparación robusta que usa el resto de la app).
  const key = normalizeTeamName(name);
  const mine = all.filter(
    (m) =>
      (normalizeTeamName(m.home_name) === key || normalizeTeamName(m.away_name) === key) &&
      !(m.competition === SPECIAL_COMPETITION && CANCELLED.includes(m.status))
  );

  const groups = [
    ...COMPETITIONS.map((c) => ({ code: c.code as string, label: c.name, short: c.short })),
    { code: SPECIAL_COMPETITION, label: SPECIAL_NAME, short: 'Especiales' },
  ]
    .map((g) => {
      const ms = mine.filter((m) => m.competition === g.code);
      return { ...g, matches: teamHistory(ms, name), record: teamRecord(ms, name) };
    })
    .filter((g) => g.matches.length > 0);
  if (groups.length > 1) {
    groups.unshift({ code: 'ALL', label: 'Todo', short: 'Todo', matches: teamHistory(mine, name), record: teamRecord(mine, name) });
  }

  const requested = mine.filter((m) => m.competition === competition);
  const special = mine.filter((m) => m.competition === SPECIAL_COMPETITION);
  return NextResponse.json({
    team: name,
    groups,
    matches: teamHistory([...requested, ...special], name),
    record: teamRecord(requested.length > 0 ? requested : special, name),
  });
}
