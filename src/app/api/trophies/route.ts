import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/session';
import { fetchAll } from '@/lib/paging';
import { trophiesFromArchive } from '@/lib/trophies';

export const dynamic = 'force-dynamic';

// Vitrina de trofeos: las copas de todos los jugadores de tu pandilla, por id de jugador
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

  return NextResponse.json({ trophies: trophiesFromArchive(rows) });
}
