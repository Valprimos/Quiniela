import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession, clearSession } from '@/lib/session';
import { isSuperAdmin } from '@/lib/admin';
import { currentSeason } from '@/lib/season';
import { syncIfStale } from '@/lib/sync';
import { LIVE_STATUSES, isLocked, liveResultOf, maxPointsFor, pointsForPrediction, resultOf } from '@/lib/scoring';
import { MatchLite, buildLiga, isFinished } from '@/lib/league';
import { COMPETITIONS, SPECIAL_COMPETITION, isCompetitionCode, specialVisible, STAGE_LABEL } from '@/lib/competitions';
import { soonestCompetition } from '@/lib/defaultCompetition';
import { reconcilePleno } from '@/lib/pleno';
import { fetchAll } from '@/lib/paging';
import { getScoring } from '@/lib/scoringServer';

export const dynamic = 'force-dynamic';

const PENDING = ['SCHEDULED', 'TIMED', 'IN_PLAY', 'PAUSED', 'LIVE'];
const COLS =
  'id,competition,matchday,stage,utc_date,status,home_name,away_name,home_crest,away_crest,home_score,away_score,admin_locked,is_pleno';

type PredRow = { player_id: string; match_id: number; pick: string; pleno_home: number | null; pleno_away: number | null };

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

  // Los puntos de esta pandilla (se piden a la vez que la sincronización)
  const scoringPromise = getScoring(session.gid);
  const syncResult = await syncIfStale();

  const supabase = db();
  const season = currentSeason();
  // Sin competición en la petición (al abrir la app), se elige la que tenga antes su próximo partido:
  // si juega antes la Champions que La Liga, se abre en Champions.
  const askedComp = req.nextUrl.searchParams.get('competition');
  const competition = isCompetitionCode(askedComp) ? askedComp : await soonestCompetition(supabase, season);

  // Traer ambas competiciones permite calcular general y combinada con los mismos
  // partidos y pronósticos, sin depender de una vista SQL que pueda tener otra regla.
  const { data: all, error: matchesError } = await supabase
    .from('matches')
    .select(COLS)
    // Los partidos especiales (ESP) viajan con los demás: suman en la combinada y salen en su propia tarjeta
    .in('competition', [...COMPETITIONS.map((c) => c.code), SPECIAL_COMPETITION])
    .eq('season', season)
    .limit(1000);
  if (matchesError) {
    console.error('Error leyendo partidos', matchesError);
    return NextResponse.json(
      { error: `No se pudo leer la base de datos: ${matchesError.message}` },
      { status: 500 }
    );
  }
  const allSeasonMatches: MatchLite[] = all ?? [];
  const allMatches = allSeasonMatches.filter((m) => m.competition === competition);
  // La clasificación de Liga real solo tiene sentido en la fase de liga (matchday < 100)
  const liga = buildLiga(allMatches.filter((m) => m.matchday < 100));
  const ligaBy = new Map(liga.map((r) => [r.team, r]));

  // Jornadas disponibles y jornada actual.
  // Un partido aplazado y reprogramado para otro día no debe retener su jornada original:
  // solo cuentan como "pendientes" los partidos que caen cerca de la fecha típica de su jornada.
  const DAY = 86400e3;
  const groups = new Map<number, { dates: number[]; pending: number[] }>();
  for (const m of allMatches) {
    const g = groups.get(m.matchday) ?? { dates: [], pending: [] };
    const t = new Date(m.utc_date).getTime();
    g.dates.push(t);
    if (PENDING.includes(m.status)) g.pending.push(t);
    groups.set(m.matchday, g);
  }
  const openCount = (g: { dates: number[]; pending: number[] }) => {
    const sorted = [...g.dates].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    return g.pending.filter((t) => Math.abs(t - median) <= 5 * DAY).length;
  };
  const matchdays = [...groups.keys()].sort((a, b) => a - b);
  const current =
    matchdays.find((md) => openCount(groups.get(md)!) > 0) ?? matchdays[matchdays.length - 1] ?? 1;
  const asked = Number(req.nextUrl.searchParams.get('matchday'));
  const matchday = matchdays.includes(asked) ? asked : current;

  const matchRows = allMatches
    .filter((m) => m.matchday === matchday)
    .sort((a, b) => new Date(a.utc_date).getTime() - new Date(b.utc_date).getTime() || a.id - b.id);
  const stageLabel = matchRows[0]?.stage ? STAGE_LABEL[matchRows[0].stage] ?? null : null;

  // El "pleno al 15" es siempre el penúltimo partido de la jornada (por orden de fecha). Se
  // recalcula en cada petición, así que se corrige solo si cambian horarios o se aplaza algo;
  // una vez empezado el pleno ya no se mueve (ver src/lib/pleno.ts).
  await reconcilePleno(supabase, matchRows);

  // La foto de perfil es opcional: si aún no se ha ejecutado la migración, se piden los jugadores sin ella
  const playersQuery = async () => {
    const withAvatar = await supabase.from('players').select('id,name,is_admin,avatar_updated_at').eq('group_id', session.gid);
    if (!withAvatar.error) return withAvatar;
    return supabase.from('players').select('id,name,is_admin').eq('group_id', session.gid);
  };
  const [{ data: players }, { data: groupRow }] = await Promise.all([
    playersQuery(),
    supabase.from('groups').select('name').eq('id', session.gid).maybeSingle(),
  ]);
  const playerRows: { id: string; name: string; is_admin?: boolean; avatar_updated_at?: string | null }[] = players ?? [];
  const avatarOf = (id: string): number | null => {
    const ts = playerRows.find((p) => p.id === id)?.avatar_updated_at;
    return ts ? new Date(ts).getTime() : null;
  };
  const playerIds = new Set(playerRows.map((p) => p.id));
  if (!playerIds.has(session.pid)) {
    // Un admin te ha expulsado de la pandilla: se cierra la sesión en vez de dejarla a medias.
    await clearSession();
    return NextResponse.json({ error: 'Ya no formas parte de esta pandilla.' }, { status: 401 });
  }
  // El rol se lee de la base de datos, no de la cookie: si a alguien le quitan el admin, deja de
  // ver el panel en la siguiente carga y no cuando caduque su sesión (180 días).
  const meAdmin = playerRows.find((p) => p.id === session.pid)?.is_admin === true;

  // Calcula los puntos desde los resultados y pronósticos actuales con la misma
  // regla que Estadísticas. Así un player_points desactualizado no altera la tabla.
  const scoring = await scoringPromise;
  const finishedAllMatches = allSeasonMatches.filter(isFinished);
  const finishedById = new Map(finishedAllMatches.map((m) => [m.id, m]));
  const finishedAllIds = finishedAllMatches.map((m) => m.id);
  const scoredPredictions: PredRow[] = [];
  let predictionsError: string | null = null;
  for (let i = 0; i < finishedAllIds.length; i += 100) {
    const ids = finishedAllIds.slice(i, i + 100);
    const rows = await fetchAll<PredRow>(async (from, to) => {
      const res = await supabase
        .from('predictions')
        .select('player_id,match_id,pick,pleno_home,pleno_away')
        .in('match_id', ids)
        .order('match_id')
        .order('player_id')
        .range(from, to);
      if (res.error) {
        predictionsError = res.error.message;
        return { data: null };
      }
      return res as { data: PredRow[] | null };
    });
    scoredPredictions.push(...rows);
    if (predictionsError) break;
  }
  if (predictionsError) {
    console.error('Error leyendo pronósticos para la clasificación', predictionsError);
    return NextResponse.json({ error: 'No se pudieron calcular los puntos de la clasificación.' }, { status: 500 });
  }

  const pointByRound = new Map<string, { player_id: string; matchday: number; points: number }>();
  const combined = new Map<string, number>();
  const generalMaxPts = new Map<string, number>();
  const combinedMaxPts = new Map<string, number>();
  // Puntos de cada jugador por competición (La Liga, Champions, partidos especiales) para el desglose de la combinada
  const byCompetition = new Map<string, Map<string, number>>();
  for (const p of scoredPredictions) {
    if (!playerIds.has(p.player_id)) continue;
    const m = finishedById.get(p.match_id);
    if (!m) continue;
    const isSpecial = m.competition === SPECIAL_COMPETITION;
    const pts = pointsForPrediction({
      result: resultOf(m.status, m.home_score, m.away_score),
      pick: p.pick,
      isPleno: m.is_pleno === true,
      isSpecial,
      homeScore: m.home_score,
      awayScore: m.away_score,
      plenoHome: p.pleno_home,
      plenoAway: p.pleno_away,
      scoring,
    });
    const maxPts = maxPointsFor({ isPleno: m.is_pleno === true, isSpecial, plenoHome: p.pleno_home, scoring });
    combined.set(p.player_id, (combined.get(p.player_id) ?? 0) + pts);
    combinedMaxPts.set(p.player_id, (combinedMaxPts.get(p.player_id) ?? 0) + maxPts);
    const comp = byCompetition.get(m.competition) ?? new Map<string, number>();
    comp.set(p.player_id, (comp.get(p.player_id) ?? 0) + pts);
    byCompetition.set(m.competition, comp);
    if (m.competition === competition) {
      const key = `${p.player_id}|${m.matchday}`;
      const previous = pointByRound.get(key);
      pointByRound.set(key, { player_id: p.player_id, matchday: m.matchday, points: (previous?.points ?? 0) + pts });
      generalMaxPts.set(p.player_id, (generalMaxPts.get(p.player_id) ?? 0) + maxPts);
    }
  }
  const finishedTotalCombined = finishedAllMatches.length;

  // ---- Partidos especiales visibles: los que aún no han acabado y, tras acabar, 48 h desde el inicio
  const nowTs = Date.now();
  const byKickoff = (a: MatchLite, b: MatchLite) => new Date(a.utc_date).getTime() - new Date(b.utc_date).getTime() || a.id - b.id;
  // Ajustes para ocultarlos (migración 14). Si esa migración aún no está, la consulta falla y se usan los de por defecto.
  const { data: extraRows } = await supabase
    .from('matches')
    .select('id,special_hidden,special_hide_hours,finished_at')
    .eq('competition', SPECIAL_COMPETITION)
    .eq('season', season);
  const extras = new Map((extraRows ?? []).map((r) => [r.id as number, r]));
  const allSpecial = allSeasonMatches.filter((m) => m.competition === SPECIAL_COMPETITION && !['CANCELLED', 'CANCELED'].includes(m.status));
  const specialRows = allSpecial
    .filter((m) => specialVisible({ utc_date: m.utc_date, finished: isFinished(m) }, extras.get(m.id), nowTs))
    .sort(byKickoff);
  const specialFinished = allSeasonMatches.filter((m) => m.competition === SPECIAL_COMPETITION && isFinished(m)).length;
  // Jugados (terminados, o ya pasados hace horas sin resultado): los que enseña el historial de partidos especiales
  const specialPast = allSeasonMatches.filter(
    (m) =>
      m.competition === SPECIAL_COMPETITION &&
      !['CANCELLED', 'CANCELED'].includes(m.status) &&
      (isFinished(m) || new Date(m.utc_date).getTime() <= Date.now() - 6 * 3600e3)
  ).length;

  // ---- Próximos partidos: partidos de OTRA jornada de la MISMA competición que se juegan despegados de su
  // jornada y dentro del tramo de la jornada que se está viendo (adelantados o aplazados). Ejemplo: la 23 se
  // reparte en dos: unos partidos se juegan antes de la 14 y el resto después de la 22, con todas las
  // jornadas intermedias jugándose en medio. Esos primeros partidos salen en la 14, no en la 23.
  // NO entra nada que se juegue después de que acabe la jornada que se está viendo (p. ej. la Champions
  // del martes 8 no sale en la jornada 15 de La Liga, que acaba el 7), ni partidos de otra competición.
  const shownIds = new Set(matchRows.map((m) => m.id));
  // Si el mismo cruce (mismos equipos, mismo día) ya sale como partido especial, no se repite aquí aunque
  // exista otra fila suya con otra competición.
  const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const pairOf = (m: MatchLite) => `${norm(m.home_name)}|${norm(m.away_name)}`;
  const specialPairs = allSpecial.map((m) => ({ pair: pairOf(m), t: new Date(m.utc_date).getTime() }));
  const duplicatesSpecial = (m: MatchLite) =>
    specialPairs.some((sp) => sp.pair === pairOf(m) && Math.abs(sp.t - new Date(m.utc_date).getTime()) < 24 * 3600e3);
  // Fecha típica de cada jornada (mediana) y fin del tramo de la jornada que se está viendo
  const medianOf = (md: number) => {
    const d = [...(groups.get(md)?.dates ?? [])].sort((a, b) => a - b);
    return d[Math.floor(d.length / 2)];
  };
  const viewedMedian = medianOf(matchday);
  const viewedEnd = Math.max(
    ...matchRows.map((m) => new Date(m.utc_date).getTime()).filter((t) => Math.abs(t - viewedMedian) <= 5 * DAY),
    -Infinity
  );
  // Solo se enseñan al estar en la jornada actual: si se navega a otra jornada, no se cuelan en ella
  const upcomingRows = matchday !== current
    ? []
    : allMatches
    .filter((m) => PENDING.includes(m.status) && !shownIds.has(m.id) && !duplicatesSpecial(m))
    .filter((m) => {
      const t = new Date(m.utc_date).getTime();
      // Despegado de su propia jornada (adelantado o aplazado)
      if (Math.abs(t - medianOf(m.matchday)) <= 5 * DAY) return false;
      // Se juega ya o en las próximas 72 h, y antes de que acabe la jornada que se está viendo
      return t >= nowTs - 3 * 3600e3 && t <= nowTs + 72 * 3600e3 && t <= viewedEnd;
    })
    .sort(byKickoff)
    .slice(0, 4);

  const ids = [...matchRows, ...specialRows, ...upcomingRows].map((m) => m.id);
  let preds: PredRow[] = [];
  if (ids.length) {
    const { data } = await supabase
      .from('predictions')
      .select('player_id,match_id,pick,pleno_home,pleno_away')
      .in('match_id', ids);
    preds = (data ?? []).filter((p) => playerIds.has(p.player_id));
  }

  const nameById = new Map(playerRows.map((p) => [p.id, p.name]));
  const now = Date.now();

  const teamInfo = (name: string, crest: string | null) => {
    const r = ligaBy.get(name);
    return {
      name,
      crest,
      pos: r && r.total.pj > 0 ? r.pos : null,
      form: r ? r.form : [],
    };
  };

  // Etiqueta de dónde pertenece un partido (para los que salen fuera de la jornada que se está viendo)
  const labelOf = (m: MatchLite) => {
    if (m.competition === SPECIAL_COMPETITION) return m.stage ?? 'Partido especial';
    const comp = COMPETITIONS.find((c) => c.code === m.competition)?.short ?? m.competition;
    const stage = m.stage ? STAGE_LABEL[m.stage] : null;
    return m.matchday >= 100 ? `${comp} · ${stage ?? 'Eliminatoria'}` : `${comp} · Jornada ${m.matchday}`;
  };

  const toDTO = (m: MatchLite) => {
    const started = new Date(m.utc_date).getTime() <= now;
    const forMatch = preds.filter((p) => p.match_id === m.id);
    const live = liveResultOf(m.status, m.home_score, m.away_score);
    const mine = forMatch.find((p) => p.player_id === session.pid);
    return {
      id: m.id,
      competition: m.competition,
      matchday: m.matchday,
      label: labelOf(m),
      isSpecial: m.competition === SPECIAL_COMPETITION,
      utcDate: m.utc_date,
      status: m.status,
      home: teamInfo(m.home_name, m.home_crest),
      away: teamInfo(m.away_name, m.away_crest),
      homeScore: m.home_score,
      awayScore: m.away_score,
      result: resultOf(m.status, m.home_score, m.away_score),
      liveResult: live,
      provisional: live != null && m.status !== 'FINISHED',
      started,
      locked: isLocked(m.status, m.utc_date, m.admin_locked),
      isPleno: m.is_pleno === true,
      myPick: mine?.pick ?? null,
      myPlenoGuess: mine?.pleno_home != null && mine?.pleno_away != null ? { home: mine.pleno_home, away: mine.pleno_away } : null,
      // Los pronósticos de los demás solo se ven cuando el partido ha empezado
      picks: started
        ? forMatch.map((p) => ({
            playerId: p.player_id,
            name: nameById.get(p.player_id) ?? '?',
            avatar: avatarOf(p.player_id),
            pick: p.pick,
            plenoGuess: p.pleno_home != null && p.pleno_away != null ? { home: p.pleno_home, away: p.pleno_away } : null,
          }))
        : [],
    };
  };

  const matches = matchRows.map(toDTO);
  const specials = specialRows.map(toDTO);
  const upcoming = upcomingRows.map(toDTO);

  // Cuántos partidos de la jornada están ahora mismo en juego.
  const jornadaHasLive = matches.some((m) => m.provisional);
  const liveCount = matches.filter((m) => m.provisional).length;

  // Clasificación en directo ("si acabara así"): puntos provisionales de los partidos que se están jugando
  // ahora mismo, en cualquier competición, con la misma regla que los puntos reales. Nunca se guardan:
  // solo sirven para pintar la pantalla; al terminar el partido pasan a ser puntos de verdad por el camino normal.
  const liveAll = allSeasonMatches.filter(
    (m) => LIVE_STATUSES.includes(m.status) && liveResultOf(m.status, m.home_score, m.away_score) != null
  );
  const liveJornadaPts = new Map<string, number>();
  const liveGeneralPts = new Map<string, number>();
  const liveCombinedPts = new Map<string, number>();
  if (liveAll.length) {
    const { data: liveRows } = await supabase
      .from('predictions')
      .select('player_id,match_id,pick,pleno_home,pleno_away')
      .in('match_id', liveAll.map((m) => m.id));
    const liveById = new Map(liveAll.map((m) => [m.id, m]));
    const addTo = (map: Map<string, number>, id: string, pts: number) => map.set(id, (map.get(id) ?? 0) + pts);
    for (const p of (liveRows ?? []) as PredRow[]) {
      if (!playerIds.has(p.player_id)) continue;
      const m = liveById.get(p.match_id);
      if (!m) continue;
      const pts = pointsForPrediction({
        result: liveResultOf(m.status, m.home_score, m.away_score),
        pick: p.pick,
        isPleno: m.is_pleno === true,
        isSpecial: m.competition === SPECIAL_COMPETITION,
        homeScore: m.home_score,
        awayScore: m.away_score,
        plenoHome: p.pleno_home,
        plenoAway: p.pleno_away,
        scoring,
      });
      if (!pts) continue;
      addTo(liveCombinedPts, p.player_id, pts);
      if (m.competition === competition) {
        addTo(liveGeneralPts, p.player_id, pts);
        if (m.matchday === matchday) addTo(liveJornadaPts, p.player_id, pts);
      }
    }
  }
  // Partidos en juego dentro del alcance de cada clasificación (para saber cuándo ofrecer la vista en directo)
  const liveCounts = {
    jornada: liveAll.filter((m) => m.competition === competition && m.matchday === matchday).length,
    general: liveAll.filter((m) => m.competition === competition).length,
    combinada: liveAll.length,
  };

  // Máximo de puntos que podía sacar cada jugador según sus PROPIOS pronósticos sobre
  // partidos ya terminados (no el total de partidos de la competición, que puede incluir
  // partidos de antes de que ese jugador empezara a jugar). Lo que vale cada cosa lo define la pandilla (scoringConfig.ts).
  const jornadaMaxPts = new Map<string, number>();
  for (const m of matches) {
    if (!m.result) continue;
    for (const c of preds.filter((p) => p.match_id === m.id)) {
      jornadaMaxPts.set(c.player_id, (jornadaMaxPts.get(c.player_id) ?? 0) + (m.isPleno ? scoring.pleno : scoring.sign));
    }
  }

  // Clasificaciones
  const total = new Map<string, number>();
  const before = new Map<string, number>(); // puntos hasta la jornada anterior a la actual
  const jornada = new Map<string, number>();
  for (const r of pointByRound.values()) {
    total.set(r.player_id, (total.get(r.player_id) ?? 0) + r.points);
    if (r.matchday < current) before.set(r.player_id, (before.get(r.player_id) ?? 0) + r.points);
    if (r.matchday === matchday) jornada.set(r.player_id, r.points);
  }
  const positions = (scores: Map<string, number>) => {
    const out = new Map<string, number>();
    for (const p of playerRows) {
      const s = scores.get(p.id) ?? 0;
      out.set(p.id, 1 + playerRows.filter((q) => (scores.get(q.id) ?? 0) > s).length);
    }
    return out;
  };
  const nowPos = positions(total);
  const prevPos = positions(before);
  const currentStarted = allMatches.some((m) => m.matchday === current && isFinished(m));

  const rank = (
    scores: Map<string, number>,
    withDelta: boolean,
    maxPts: Map<string, number>,
    livePts: Map<string, number>
  ) =>
    playerRows
      .map((p) => ({
        playerId: p.id,
        name: p.name,
        avatar: avatarOf(p.id),
        points: scores.get(p.id) ?? 0,
        // subida (+) o bajada (-) de puestos respecto a antes de la jornada actual
        delta: withDelta && currentStarted ? (prevPos.get(p.id) ?? 0) - (nowPos.get(p.id) ?? 0) : 0,
        // máximo de puntos que podía sacar ESTE jugador según sus propios pronósticos,
        // no el total de partidos de la competición (para el % individual)
        maxPts: maxPts.get(p.id) ?? 0,
        // puntos provisionales que sumaría si los partidos en juego acabaran como van ahora
        live: livePts.get(p.id) ?? 0,
      }))
      .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'es'));

  // Clasificación combinada calculada arriba con esos mismos pronósticos y puntos.
  const rankingCombinada = playerRows
    .map((p) => ({
      playerId: p.id,
      name: p.name,
      avatar: avatarOf(p.id),
      points: combined.get(p.id) ?? 0,
      delta: 0,
      maxPts: combinedMaxPts.get(p.id) ?? 0,
      live: liveCombinedPts.get(p.id) ?? 0,
      // Desglose al pulsar los puntos: La Liga, Champions y partidos especiales
      byComp: Object.fromEntries(
        [...COMPETITIONS.map((c) => c.code as string), SPECIAL_COMPETITION].map((code) => [code, byCompetition.get(code)?.get(p.id) ?? 0])
      ),
    }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'es'));

  return NextResponse.json({
    // El nombre sale de la base de datos (no de la cookie) para reflejar al instante un cambio de nombre
    me: {
      id: session.pid,
      name: nameById.get(session.pid) ?? session.name,
      admin: meAdmin,
      // Administrador general: el único que ve y usa las herramientas que afectan a todas las pandillas
      superAdmin: meAdmin ? await isSuperAdmin({ ...session, admin: true }) : false,
      avatar: avatarOf(session.pid),
      group: groupRow?.name ?? '',
    },
    season,
    competition,
    competitions: COMPETITIONS.map((c) => ({ code: c.code, name: c.name, short: c.short })),
    matchday,
    stageLabel,
    currentMatchday: current,
    matchdays,
    matches,
    specials,
    upcoming,
    specialFinished,
    specialPast,
    scoring,
    finished: matches.filter((m) => m.result).length,
    finishedTotal: allMatches.filter(isFinished).length,
    finishedTotalCombined,
    jornadaComplete: matches.length > 0 && matches.every((m) => m.result),
    jornadaLive: jornadaHasLive,
    liveCount,
    live: liveCounts,
    rankingJornada: rank(jornada, false, jornadaMaxPts, liveJornadaPts),
    rankingGeneral: rank(total, true, generalMaxPts, liveGeneralPts),
    rankingCombinada,
    syncNotice: syncResult.find((s) => s.error)?.error
      ? syncResult.filter((s) => s.error).map((s) => `${s.competition}: ${s.error}`)
      : null,
  });
}
