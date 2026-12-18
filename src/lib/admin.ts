import { NextResponse } from 'next/server';
import { db } from './db';
import { getSession, Session } from './session';

// Comprueba sesión + que sea admin de su pandilla. Devuelve la sesión o una respuesta de error ya lista.
// Vale para todo lo que afecta SOLO a la pandilla del admin (jugadores, PIN, pronósticos, premios...).
//
// El rol se mira EN LA BASE DE DATOS, no en la cookie. La cookie guarda lo que el jugador era al
// entrar y dura 180 días, así que si se le quita el rol a alguien (o se le expulsa) seguiría siendo
// admin hasta que caducara su sesión. Con esto el cambio surte efecto en la siguiente petición.
export async function requireAdmin(): Promise<Session | NextResponse> {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

  const { data: player, error } = await db()
    .from('players')
    .select('id,name,group_id,is_admin')
    .eq('id', session.pid)
    .maybeSingle();
  if (error) {
    return NextResponse.json({ error: 'No se pudo comprobar tu cuenta. Inténtalo otra vez.' }, { status: 503 });
  }
  if (!player) {
    return NextResponse.json({ error: 'Ya no formas parte de esta pandilla.' }, { status: 401 });
  }
  if (!player.is_admin) {
    return NextResponse.json({ error: 'Solo un admin puede hacer esto.' }, { status: 403 });
  }

  // Se devuelve la sesión con los datos de ahora (pandilla y nombre incluidos): si un admin ha
  // cambiado de nombre o de pandilla, la petición trabaja con los datos buenos, no con los de la cookie.
  return { ...session, name: player.name as string, gid: player.group_id as string, admin: true };
}

// ---------- Administrador general ----------
// Los partidos, resultados, xG, el pleno al 15 y los bloqueos de jornada son COMPARTIDOS por todas las
// pandillas. Como cualquiera puede crear una pandilla (y queda como admin de ella), ser admin de pandilla
// no basta para tocarlos: hace falta ser administrador general.
//
// Quién lo es:
//   1. Si existe SUPERADMIN_PLAYER_IDS (ids de jugador separados por comas), solo esos jugadores.
//   2. Si no, los admins de la pandilla más antigua (la primera que se creó, que es la tuya).
// En ambos casos se comprueba en la base de datos que el jugador sigue existiendo y sigue siendo admin,
// así que quitar el rol de admin surte efecto al instante y no cuando caduque la cookie.

let oldestGroup: { id: string; at: number } | null = null;
const OLDEST_TTL_MS = 60_000;

async function oldestGroupId(): Promise<string | null> {
  if (oldestGroup && Date.now() - oldestGroup.at < OLDEST_TTL_MS) return oldestGroup.id;
  const { data } = await db().from('groups').select('id').order('created_at', { ascending: true }).limit(1).maybeSingle();
  if (!data) return null;
  oldestGroup = { id: data.id as string, at: Date.now() };
  return oldestGroup.id;
}

export async function isSuperAdmin(session: Session): Promise<boolean> {
  if (!session.admin) return false;
  const { data: player } = await db()
    .from('players')
    .select('id,group_id,is_admin')
    .eq('id', session.pid)
    .maybeSingle();
  if (!player || !player.is_admin) return false;

  const configured = (process.env.SUPERADMIN_PLAYER_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (configured.length) return configured.includes(player.id as string);

  return (await oldestGroupId()) === player.group_id;
}

// Igual que requireAdmin, pero para lo que afecta a todas las pandillas.
export async function requireSuperAdmin(): Promise<Session | NextResponse> {
  const session = await requireAdmin();
  if (session instanceof NextResponse) return session;
  if (!(await isSuperAdmin(session))) {
    return NextResponse.json({ error: 'Solo el administrador general puede hacer esto.' }, { status: 403 });
  }
  return session;
}

// ¿Sigue siendo admin este jugador ahora mismo? Para las rutas que atienden a todo el mundo (no
// pueden usar requireAdmin, que corta a quien no es admin) pero que enseñan algo solo al admin.
// Mismo criterio que requireAdmin: la base de datos manda, no la cookie.
export async function isAdminNow(playerId: string): Promise<boolean> {
  const { data } = await db().from('players').select('is_admin').eq('id', playerId).maybeSingle();
  return data?.is_admin === true;
}
