import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/session';
import { sanitizeStyle } from '@/lib/cabinet';

export const dynamic = 'force-dynamic';

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

// Guardar cómo luce TU vitrina.
//   { wood, wall, light, crest, motto }   estilo nuevo (lo que no sea una opción conocida se descarta)
//   { reset: true }                        vuelve a la vitrina por defecto
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return fail('Sesión caducada. Vuelve a entrar.', 401);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return fail('Petición no válida.');

  const style = body.reset ? null : sanitizeStyle(body);
  // Solo se puede tocar la vitrina propia: el jugador sale de la sesión, nunca de la petición
  const { error } = await db().from('players').update({ cabinet: style }).eq('id', session.pid);
  if (error) {
    return fail(
      error.code === '42703' || /cabinet/i.test(error.message ?? '')
        ? 'Falta ejecutar la migración de la vitrina en Supabase (migration-11-vitrina.sql).'
        : 'No se pudo guardar tu vitrina.',
      500
    );
  }
  return NextResponse.json({ ok: true, style });
}
