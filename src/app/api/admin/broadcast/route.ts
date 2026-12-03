import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireSuperAdmin } from '@/lib/admin';
import { currentSeason } from '@/lib/season';
import { SPECIAL_COMPETITION } from '@/lib/competitions';
import { SubRow, pushConfigured, sendPush } from '@/lib/push';

export const dynamic = 'force-dynamic';

// Avisos que escribe el administrador general y llegan a todos los dispositivos con los avisos activados
// (o solo a los suyos, para probarlos antes). Los envía a mano, no hay nada automático.
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const TTL_SECONDS = 12 * 3600; // si el móvil está apagado, se entrega hasta 12 h después

export async function GET() {
  const session = await requireSuperAdmin();
  if (session instanceof NextResponse) return session;
  const supabase = db();
  const [subs, specials] = await Promise.all([
    supabase.from('push_subscriptions').select('player_id'),
    supabase
      .from('matches')
      .select('id,stage,utc_date,status,home_name,away_name,home_score,away_score')
      .eq('competition', SPECIAL_COMPETITION)
      .eq('season', currentSeason())
      .order('utc_date', { ascending: false })
      .limit(10),
  ]);
  const rows = subs.data ?? [];
  return NextResponse.json({
    configured: pushConfigured(),
    devices: rows.length,
    players: new Set(rows.map((r) => r.player_id as string)).size,
    mine: rows.filter((r) => r.player_id === session.pid).length,
    specials: specials.data ?? [],
  });
}

export async function POST(req: NextRequest) {
  const session = await requireSuperAdmin();
  if (session instanceof NextResponse) return session;
  if (!pushConfigured()) return fail('Los avisos no están configurados en el servidor.', 503);

  const body = await req.json().catch(() => null);
  const title = String(body?.title ?? '').trim();
  const text = String(body?.body ?? '').trim();
  const to = body?.to === 'me' ? 'me' : 'all';
  if (!title || title.length > 60) return fail('El título es obligatorio y como mucho de 60 caracteres.');
  if (!text || text.length > 180) return fail('El texto es obligatorio y como mucho de 180 caracteres.');

  const supabase = db();
  let query = supabase.from('push_subscriptions').select('id,endpoint,p256dh,auth');
  if (to === 'me') query = query.eq('player_id', session.pid);
  const { data } = await query;
  const subs = (data ?? []) as SubRow[];
  if (!subs.length) return fail(to === 'me' ? 'Tú no tienes los avisos activados en ningún dispositivo.' : 'Nadie tiene los avisos activados.', 404);

  // Etiqueta única: un aviso nuevo no sustituye al anterior si llegan seguidos
  const payload = { title, body: text, url: '/', tag: `quiniela-novedad-${Date.now()}` };
  let sent = 0;
  let failed = 0;
  const gone: string[] = [];
  for (let i = 0; i < subs.length; i += 10) {
    const outcomes = await Promise.all(subs.slice(i, i + 10).map((s) => sendPush(s, payload, { ttl: TTL_SECONDS })));
    outcomes.forEach((o, k) => {
      if (o === 'ok') sent++;
      else if (o === 'gone') gone.push(subs[i + k].id);
      else failed++;
    });
  }
  if (gone.length) await supabase.from('push_subscriptions').delete().in('id', gone);
  return NextResponse.json({ ok: true, total: subs.length, sent, removed: gone.length, failed });
}
