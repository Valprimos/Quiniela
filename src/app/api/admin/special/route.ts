import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireSuperAdmin } from '@/lib/admin';
import { currentSeason } from '@/lib/season';
import { COMPETITIONS, SPECIAL_COMPETITION } from '@/lib/competitions';

export const dynamic = 'force-dynamic';

// Partidos especiales (p. ej. un cruce de Copa): los crea, corrige y quita un administrador general.
// Son compartidos por todas las pandillas, igual que el resto de partidos. Para poner el resultado se usa
// /api/admin/fix-result, que vale para cualquier partido.
const FIRST_ID = 9_000_001; // muy por encima de los ids de football-data.org: no chocan

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

// Si el equipo ya está en la base de datos (La Liga, Champions) se reutiliza su escudo
async function crestFor(name: string): Promise<string | null> {
  const supabase = db();
  const home = await supabase.from('matches').select('home_crest').ilike('home_name', name).not('home_crest', 'is', null).limit(1);
  if (home.data?.[0]?.home_crest) return home.data[0].home_crest as string;
  const away = await supabase.from('matches').select('away_crest').ilike('away_name', name).not('away_crest', 'is', null).limit(1);
  return (away.data?.[0]?.away_crest as string | undefined) ?? null;
}

const cleanCrest = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  return /^(https:\/\/|\/)/.test(s) ? s.slice(0, 500) : null;
};

export async function GET() {
  const session = await requireSuperAdmin();
  if (session instanceof NextResponse) return session;
  const supabase = db();
  const season = currentSeason();
  const cols = 'id,stage,utc_date,status,home_name,away_name,home_score,away_score';
  const list = (select: string) =>
    supabase.from('matches').select(select).eq('competition', SPECIAL_COMPETITION).eq('season', season).order('utc_date', { ascending: false }).limit(50);
  // Con los ajustes de ocultar (migración 14); si aún no está, se lee sin ellos y se avisa
  let needsMigration = false;
  let matches = await list(`${cols},special_hidden,special_hide_hours,finished_at`);
  if (matches.error) {
    needsMigration = true;
    matches = await list(cols);
  }
  const saved = await supabase
    .from('matches')
    .select('home_name,home_crest,away_name,away_crest')
    .in('competition', [...COMPETITIONS.map((c) => c.code), SPECIAL_COMPETITION])
    .eq('season', season)
    .limit(1000);
  if (matches.error) return fail('No se pudieron leer los partidos especiales.', 500);

  // Equipos que ya hay guardados (con su escudo) para elegirlos con un toque al crear un partido
  const crests = new Map<string, string | null>();
  const add = (name: string, crest: string | null) => {
    if (!crests.has(name) || (!crests.get(name) && crest)) crests.set(name, crest);
  };
  for (const m of saved.data ?? []) {
    add(m.home_name as string, (m.home_crest as string | null) ?? null);
    add(m.away_name as string, (m.away_crest as string | null) ?? null);
  }
  const teams = [...crests].map(([name, crest]) => ({ name, crest })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return NextResponse.json({ matches: matches.data ?? [], teams, needsMigration });
}

// Ocultar o mostrar un partido especial a mano, o elegir cuántas horas después del final se oculta solo
export async function PATCH(req: NextRequest) {
  const session = await requireSuperAdmin();
  if (session instanceof NextResponse) return session;
  const body = await req.json().catch(() => null);
  const id = Number(body?.id);
  if (!Number.isInteger(id)) return fail('Partido no válido.');
  const update: Record<string, unknown> = {};
  if (typeof body?.hidden === 'boolean') update.special_hidden = body.hidden;
  if (body?.hideHours !== undefined) {
    const h = Number(body.hideHours);
    if (!Number.isInteger(h) || h < 0 || h > 720) return fail('Las horas no son válidas.');
    update.special_hide_hours = h;
  }
  if (!Object.keys(update).length) return fail('No hay nada que cambiar.');
  const { error } = await db().from('matches').update(update).eq('id', id).eq('competition', SPECIAL_COMPETITION);
  if (error) return fail('No se pudo guardar. ¿Has ejecutado la migración 14?', 500);
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  const session = await requireSuperAdmin();
  if (session instanceof NextResponse) return session;

  const body = await req.json().catch(() => null);
  const home = String(body?.home ?? '').trim().slice(0, 60);
  const away = String(body?.away ?? '').trim().slice(0, 60);
  const label = String(body?.label ?? '').trim().slice(0, 80) || 'Partido especial';
  const date = new Date(String(body?.utcDate ?? ''));
  if (!home || !away) return fail('Pon los dos equipos.');
  if (Number.isNaN(date.getTime())) return fail('La fecha y la hora no son válidas.');

  const supabase = db();
  const { data: last } = await supabase
    .from('matches')
    .select('id')
    .eq('competition', SPECIAL_COMPETITION)
    .order('id', { ascending: false })
    .limit(1);
  const id = Math.max(FIRST_ID, ((last?.[0]?.id as number | undefined) ?? FIRST_ID - 1) + 1);

  const { error } = await supabase.from('matches').insert({
    id,
    competition: SPECIAL_COMPETITION,
    season: currentSeason(),
    matchday: 1,
    stage: label,
    utc_date: date.toISOString(),
    status: 'TIMED',
    home_name: home,
    away_name: away,
    home_crest: cleanCrest(body?.homeCrest) ?? (await crestFor(home)),
    away_crest: cleanCrest(body?.awayCrest) ?? (await crestFor(away)),
    manual_override: true,
  });
  if (error) return fail('No se pudo crear el partido.', 500);
  return NextResponse.json({ ok: true, id });
}

// Quitar un partido especial (se borran también los pronósticos de ese partido)
export async function DELETE(req: NextRequest) {
  const session = await requireSuperAdmin();
  if (session instanceof NextResponse) return session;
  const body = await req.json().catch(() => null);
  const id = Number(body?.id);
  if (!Number.isInteger(id)) return fail('Partido no válido.');
  const { error } = await db().from('matches').delete().eq('id', id).eq('competition', SPECIAL_COMPETITION);
  if (error) return fail('No se pudo quitar el partido.', 500);
  return NextResponse.json({ ok: true });
}
