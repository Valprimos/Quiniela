-- Límite de intentos de PIN. Ejecuta esto una vez en Supabase > SQL Editor.
--
-- POR QUÉ EN LA BASE DE DATOS Y NO EN EL CÓDIGO
-- En Vercel cada petición puede caer en una instancia distinta (y las instancias se apagan solas),
-- así que un contador en memoria no frena a nadie: basta con volver a intentarlo para que la
-- siguiente petición aterrice en una instancia con el contador a cero. Aquí el contador vive en
-- una tabla, así que es el mismo para todas las instancias.
--
-- POR QUÉ POR JUGADOR Y NO POR IP
-- Cambiar de red o de móvil reinicia una cuenta por IP. La clave es el jugador: sus fallos se
-- acumulan vengan de donde vengan. Si el ataque se reparte entre 10.000 IPs, siguen siendo
-- 10.000 fallos contra el mismo jugador y el mismo bloqueo.
--
-- REGLA
--   Fallos 1 a 4: no se bloquea (cualquiera se equivoca al teclear).
--   Fallo 5: 1 minuto · 6: 2 min · 7: 4 min · 8: 8 min · 9: 16 min · 10 y siguientes: 30 min.
--   Un acierto borra la fila: el contador vuelve a cero.
-- Con eso, probar las 10.000 combinaciones de un PIN de 4 cifras deja de ser cosa de minutos.

create table if not exists login_attempts (
  player_id uuid primary key references players(id) on delete cascade,
  failed integer not null default 0,
  locked_until timestamptz,
  last_failed_at timestamptz not null default now()
);

alter table login_attempts enable row level security;

-- Apunta un fallo y devuelve hasta cuándo queda bloqueado (null si todavía no toca bloquear).
-- Se hace en una sola función para que el incremento sea atómico: dos intentos a la vez cuentan dos.
create or replace function public.login_failed(p_player uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_failed integer;
  v_lock timestamptz;
begin
  insert into login_attempts (player_id, failed, last_failed_at)
  values (p_player, 1, now())
  on conflict (player_id) do update
    set failed = login_attempts.failed + 1,
        last_failed_at = now()
  returning failed into v_failed;

  if v_failed >= 5 then
    -- 5 -> 60 s, 6 -> 120 s, 7 -> 240 s... tope 30 min
    v_lock := now() + make_interval(secs => least(1800, 60 * power(2, v_failed - 5))::int);
    update login_attempts set locked_until = v_lock where player_id = p_player;
  end if;

  return v_lock;
end;
$$;

-- Solo el servidor (service role) puede llamarla. Sin esto, cualquiera con la clave pública
-- (la anon key) podría llamar a la función por RPC y bloquear a un jugador a propósito.
revoke all on function public.login_failed(uuid) from public, anon, authenticated;
grant execute on function public.login_failed(uuid) to service_role;

-- Limpieza opcional: las filas de jugadores que ya no fallan se borran solas al acertar el PIN.
-- Las que se quedan de jugadores inactivos no molestan (una fila por jugador), pero por si acaso:
delete from login_attempts where last_failed_at < now() - interval '180 days';
