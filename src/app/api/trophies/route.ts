import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/session';
import { fetchAll } from '@/lib/paging';
import { trophiesFromArchive } from '@/lib/trophies';
import { sanitizeStyle, type CabinetStyle } from '@/lib/cabinet';

export const dynamic = 'force-dynamic';

// Vitrina de trofeos: las copas de todos los jugadores de tu pandilla y cómo ha personalizado cada uno la suya,
// por id de jugador
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

  type Row = { competition: string; season: number; player_id: string; points: number };
  const rows = await fetchAll<Row>(async (from, to) => {
    const res = await db()
      .from('season_archive')
      .select('competition,season,player_id,points')
      .eq('group_id', session.gid)
      .order('season')
      .order('player_id')
      .range(from, to);
    if (res.error) throw new Error(`archivo: ${res.error.message}`);
    return res as { data: Row[] | null };
  });

  // Estilo de cada vitrina. Si aún no se ha ejecutado la migración (columna inexistente), todas salen por defecto.
  const cabinets: Record<string, CabinetStyle> = {};
  const styled = await db().from('players').select('id,cabinet').eq('group_id', session.gid).not('cabinet', 'is', null);
  if (!styled.error) {
    for (const p of (styled.data ?? []) as { id: string; cabinet: unknown }[]) cabinets[p.id] = sanitizeStyle(p.cabinet);
  }

  return NextResponse.json({ trophies: trophiesFromArchive(rows), cabinets });
}
