import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/session';
import { currentSeason } from '@/lib/season';
import { SPECIAL_COMPETITION } from '@/lib/competitions';
import { pointsForPrediction, resultOf } from '@/lib/scoring';

export const dynamic = 'force-dynamic';

// Historial de partidos especiales ya terminados de esta temporada (también los que se han ocultado de
// Pronósticos): resultado, tu jugada y, al desplegar, la de cada jugador con sus puntos.
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  const supabase = db();

  const { data: matches, error } = await supabase
    .from('matches')
    .select('id,stage,utc_date,status,home_name,away_name,home_crest,away_crest,home_score,away_score')
    .eq('competition', SPECIAL_COMPETITION)
    .eq('season', currentSeason())
    .eq('status', 'FINISHED')
    .order('utc_date', { ascending: false })
    .limit(100);
  if (error) return NextResponse.json({ error: 'No se pudo leer el historial.' }, { status: 500 });
  const finished = (matches ?? []).filter((m) => m.home_score != null && m.away_score != null);
  if (!finished.length) return NextResponse.json({ items: [] });

  // La foto de perfil es opcional: si aún no se ha ejecutado la migración, se piden los jugadores sin ella
  const withAvatar = await supabase.from('players').select('id,name,avatar_updated_at').eq('group_id', session.gid);
  const players: { id: string; name: string; avatar_updated_at?: string | null }[] = withAvatar.error
    ? ((await supabase.from('players').select('id,name').eq('group_id', session.gid)).data ?? [])
    : (withAvatar.data ?? []);
  const byId = new Map(players.map((p) => [p.id, p]));

  const { data: preds } = await supabase
    .from('predictions')
    .select('player_id,match_id,pick,pleno_home,pleno_away')
    .in('match_id', finished.map((m) => m.id));

  const items = finished.map((m) => {
    const result = resultOf(m.status, m.home_score, m.away_score);
    const plays = (preds ?? [])
      .filter((p) => p.match_id === m.id && byId.has(p.player_id))
      .map((p) => {
        const pl = byId.get(p.player_id)!;
        const guess = p.pleno_home != null && p.pleno_away != null ? { home: p.pleno_home as number, away: p.pleno_away as number } : null;
        return {
          playerId: p.player_id as string,
          name: pl.name,
          avatar: pl.avatar_updated_at ? new Date(pl.avatar_updated_at).getTime() : null,
          pick: p.pick as string,
          plenoGuess: guess,
          points: pointsForPrediction({
            result,
            pick: p.pick,
            isPleno: false,
            isSpecial: true,
            homeScore: m.home_score,
            awayScore: m.away_score,
            plenoHome: p.pleno_home,
            plenoAway: p.pleno_away,
          }),
        };
      })
      .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'es'));
    return {
      id: m.id as number,
      label: (m.stage as string | null) ?? 'Partido especial',
      utcDate: m.utc_date as string,
      home: { name: m.home_name as string, crest: (m.home_crest as string | null) ?? null },
      away: { name: m.away_name as string, crest: (m.away_crest as string | null) ?? null },
      homeScore: m.home_score as number,
      awayScore: m.away_score as number,
      result,
      plays,
      noPlay: players.length - plays.length,
    };
  });
  return NextResponse.json({ items });
}
