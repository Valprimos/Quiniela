-- Instalación desde cero. Ejecuta esto una vez en Supabase > SQL Editor.
-- (Si ya tenías la versión anterior de la quiniela en marcha, usa
--  supabase/migration-2-multigrupo.sql en su lugar, no este archivo.)

create extension if not exists pgcrypto;

create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table players (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  name text not null,
  name_key text generated always as (lower(name)) stored,
  pin_hash text not null,
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  unique (group_id, name_key)
);

-- Los partidos son los mismos para todas las pandillas: no llevan group_id.
create table matches (
  id integer primary key,               -- id de football-data.org
  competition text not null,            -- 'PD' Primera, 'SD' Segunda, 'CL' Champions
  season integer not null,
  matchday integer not null,
  stage text,                           -- fase real (para la Champions: liguilla, octavos...)
  utc_date timestamptz not null,
  status text not null,
  home_name text not null,
  away_name text not null,
  home_crest text,
  away_crest text,
  home_score integer,
  away_score integer,
  manual_override boolean not null default false, -- true = un admin lo corrigió a mano
  admin_locked boolean not null default false,     -- true = un admin lo bloqueó a mano
  is_pleno boolean not null default false,         -- el "pleno al 15" de la jornada (marcador exacto)
  is_special boolean not null default false,       -- partido puntual fuera de las jornadas
  home_xg numeric(4,2),                            -- xG del local (índice de suerte); ver migration-8-xg.sql
  away_xg numeric(4,2),
  xg_source text,                                  -- 'sofascore' (scripts/import-xg.py), 'manual' o 'understat' (antiguo)
  updated_at timestamptz not null default now()
);
create index matches_comp_season_matchday_idx on matches (competition, season, matchday);

create table predictions (
  player_id uuid not null references players(id) on delete cascade,
  match_id integer not null references matches(id) on delete cascade,
  pick char(1) not null check (pick in ('1', 'X', '2')),
  pleno_home smallint, -- solo si este partido es el "pleno al 15" de su jornada
  pleno_away smallint,
  updated_at timestamptz not null default now(),
  primary key (player_id, match_id)
);

create table sync_state (
  competition text primary key,
  last_synced timestamptz
);
insert into sync_state (competition) values ('PD'), ('SD'), ('CL');

create table season_archive (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups(id) on delete cascade,
  competition text not null,
  season integer not null,
  player_id uuid not null references players(id) on delete cascade,
  player_name text not null,
  points integer not null,
  pos integer not null,
  archived_at timestamptz not null default now(),
  unique (group_id, competition, season, player_id)
);

-- Puntos por jugador, competición y jornada: 1 punto por acierto en partidos normales.
-- Pleno al 15: 3 puntos solo por acertar marcador exacto. Partido especial: pronóstico
-- exacto obligatorio; 3 puntos por pleno y 1 si al menos acierta el signo.
create view player_points with (security_invoker = true) as
select
  pr.player_id,
  m.competition,
  m.season,
  m.matchday,
  sum(
    case
      when m.is_pleno then
        case when pr.pleno_home = m.home_score and pr.pleno_away = m.away_score then 3 else 0 end
      when m.is_special then
        case
          when pr.pleno_home = m.home_score and pr.pleno_away = m.away_score then 3
          when pr.pick = case
            when m.home_score > m.away_score then '1'
            when m.home_score < m.away_score then '2'
            else 'X'
          end then 1
          else 0
        end
      else
        case
          when pr.pick = case
            when m.home_score > m.away_score then '1'
            when m.home_score < m.away_score then '2'
            else 'X'
          end then 1
          else 0
        end
    end
  ) as points
from predictions pr
join matches m on m.id = pr.match_id
where m.status = 'FINISHED' and m.home_score is not null and m.away_score is not null
group by pr.player_id, m.competition, m.season, m.matchday;

-- Solo el servidor (service role) accede a los datos
alter table groups enable row level security;
alter table players enable row level security;
alter table matches enable row level security;
alter table predictions enable row level security;
alter table sync_state enable row level security;
alter table season_archive enable row level security;

-- Avisos push (PWA): ver migration-4-push.sql

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references players(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  lead_hours smallint not null default 3 check (lead_hours between 1 and 48),
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_player_idx on push_subscriptions (player_id);

-- Qué avisos ya se han enviado a cada dispositivo (para no repetirlos en cada pasada del cron)
create table if not exists push_sent (
  subscription_id uuid not null references push_subscriptions(id) on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (subscription_id, key)
);

alter table push_subscriptions enable row level security;
alter table push_sent enable row level security;

-- Foto de perfil: ver migration-5-perfil.sql
alter table players add column if not exists avatar text;
alter table players add column if not exists avatar_updated_at timestamptz;

-- Estado de la sincronización: ver migration-6-sync.sql
alter table sync_state add column if not exists last_ok timestamptz;
alter table sync_state add column if not exists last_error text;

-- Pleno al 15 elegido a mano por un admin (ver migration-7-pleno-manual.sql)
create table if not exists pleno_overrides (
  match_id integer primary key references matches(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table pleno_overrides enable row level security;

-- Predicciones de temporada (ver migration-10-predicciones-temporada.sql)

-- Lo que predice cada jugador (una fila por jugador y temporada).
--   ranking : lista ordenada de equipos (del 1.º al último)
--   awards  : { liga_pichichi: '…', liga_asistente: '…', … }
--   primo   : su propuesta privada de futbolista para el premio mundial
create table if not exists season_picks (
  player_id uuid not null references players(id) on delete cascade,
  season integer not null,
  ranking jsonb,
  awards jsonb not null default '{}'::jsonb,
  primo text,
  updated_at timestamptz not null default now(),
  primary key (player_id, season)
);

-- Ajustes y resultados oficiales por pandilla y temporada (los gestiona el admin).
--   deadline    : cierre de las predicciones (null = el de por defecto)
--   zones       : tramos clave { champions: [1,4], europa: [5,6], conference: [7,7], relegation: [18,20] }
--   results     : { order: [equipos] | null, awards: { clave: [ganadores] } }
--   primo_stage : 'nominate' (votos privados) | 'vote' (votación final abierta) | 'closed' (resultado)
create table if not exists season_settings (
  group_id uuid not null references groups(id) on delete cascade,
  season integer not null,
  deadline timestamptz,
  zones jsonb,
  results jsonb,
  primo_stage text not null default 'nominate' check (primo_stage in ('nominate', 'vote', 'closed')),
  updated_at timestamptz not null default now(),
  primary key (group_id, season)
);

-- Votación final al Mejor futbolista del mundo. La identidad de cada voto se revela al votar todos o al cerrar.
create table if not exists primo_votes (
  player_id uuid not null references players(id) on delete cascade,
  season integer not null,
  nominee text not null,
  updated_at timestamptz not null default now(),
  primary key (player_id, season)
);

alter table season_picks enable row level security;
alter table season_settings enable row level security;
alter table primo_votes enable row level security;
