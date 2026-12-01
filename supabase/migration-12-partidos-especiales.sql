-- Partido especial Ávila-Getafe: 1X2 = 1 punto; marcador exacto = 3.
-- Ejecutar una vez en Supabase SQL Editor después de las migraciones anteriores.

alter table matches
  add column if not exists is_special boolean not null default false;

create or replace view player_points with (security_invoker = true) as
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

do $$
declare
  getafe_crest text;
begin
  select coalesce(
    (
      select home_crest from matches
      where home_name ilike '%Getafe%' and home_crest is not null
      order by season desc, utc_date desc limit 1
    ),
    (
      select away_crest from matches
      where away_name ilike '%Getafe%' and away_crest is not null
      order by season desc, utc_date desc limit 1
    )
  ) into getafe_crest;

  insert into matches (
    id, competition, season, matchday, stage, utc_date, status,
    home_name, away_name, home_crest, away_crest,
    home_score, away_score, manual_override, admin_locked, is_pleno, is_special
  ) values (
    -2026120303, 'CL', 2026, 999, 'SPECIAL', '2026-12-03T18:00:00Z', 'SCHEDULED',
    'Real Ávila', 'Getafe', '/teams/real-avila.png', getafe_crest,
    null, null, true, false, false, true
  ) on conflict (id) do nothing;
end $$;
