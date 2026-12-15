import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin';
import { DEFAULT_SCORING, validateScoring } from '@/lib/scoringConfig';
import { getScoring, saveScoring } from '@/lib/scoringServer';

export const dynamic = 'force-dynamic';

// Puntos de la pandilla del admin: cuánto suma cada cosa. Afecta solo a su pandilla (los partidos y los resultados
// son compartidos, pero cada pandilla puntúa a su manera). Los puntos se calculan al momento con los resultados y
// pronósticos guardados, así que cambiarlos recalcula también lo ya jugado de la temporada en curso.
export async function GET() {
  const session = await requireAdmin();
  if (session instanceof NextResponse) return session;
  return NextResponse.json({ scoring: await getScoring(session.gid), defaults: DEFAULT_SCORING });
}

export async function PUT(req: NextRequest) {
  const session = await requireAdmin();
  if (session instanceof NextResponse) return session;
  const body = await req.json().catch(() => null);
  const checked = validateScoring(body?.scoring);
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
  const saved = await saveScoring(session.gid, checked.scoring);
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: 500 });
  return NextResponse.json({ ok: true, scoring: checked.scoring });
}
