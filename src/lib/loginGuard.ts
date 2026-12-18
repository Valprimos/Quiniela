import { db } from './db';

// Límite de intentos de PIN. El contador vive en la tabla login_attempts (migración 16), no en
// memoria: en Vercel cada petición puede caer en una instancia distinta, así que un contador en
// el proceso no frena a nadie. La clave es el jugador, así que cambiar de IP o de móvil no reinicia
// la cuenta.
//
// Si la migración todavía no está ejecutada, todo esto se comporta como antes (no bloquea nada)
// y la app sigue funcionando: es el mismo criterio que el resto del proyecto con las migraciones
// que aún no se han aplicado.

export type LoginGuard = { lockedUntil: number | null; failed: number };

const SIN_BLOQUEO: LoginGuard = { lockedUntil: null, failed: 0 };

// Si la migración 16 todavía no está ejecutada, la tabla no existe. Eso no es un error que haya
// que gritar en los logs en cada intento: simplemente se comporta como antes de este cambio.
const sinTabla = (message: string | undefined): boolean => /login_attempts|does not exist|schema cache/i.test(message ?? '');

// ¿Está bloqueado este jugador ahora mismo?
export async function loginGuard(playerId: string): Promise<LoginGuard> {
  const { data, error } = await db()
    .from('login_attempts')
    .select('failed,locked_until')
    .eq('player_id', playerId)
    .maybeSingle();
  if (error) return SIN_BLOQUEO;

  const until = data?.locked_until ? new Date(data.locked_until as string).getTime() : null;
  return {
    lockedUntil: until != null && until > Date.now() ? until : null,
    failed: (data?.failed as number | undefined) ?? 0,
  };
}

// Apunta un intento fallido (y decide el bloqueo). No lanza: un fallo aquí no puede impedir
// que el usuario reciba su "Nombre o PIN incorrectos".
export async function loginFailed(playerId: string): Promise<void> {
  const { error } = await db().rpc('login_failed', { p_player: playerId });
  if (error && !sinTabla(error.message)) console.error('No se pudo apuntar el intento fallido', error.message);
}

// Acierto: el contador vuelve a cero.
export async function loginOk(playerId: string): Promise<void> {
  const { error } = await db().from('login_attempts').delete().eq('player_id', playerId);
  if (error && !sinTabla(error.message)) console.error('No se pudo limpiar el contador de intentos', error.message);
}

// Texto para el aviso de bloqueo, en minutos y en singular/plural.
export function lockMessage(lockedUntil: number): string {
  const mins = Math.max(1, Math.ceil((lockedUntil - Date.now()) / 60_000));
  return `Demasiados intentos fallidos. Espera ${mins} ${mins === 1 ? 'minuto' : 'minutos'} o pide a un admin de tu pandilla que te cambie el PIN.`;
}
