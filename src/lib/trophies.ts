import { COMPETITIONS } from './competitions';

// Una copa = una temporada cerrada ganada en una competición. Salen del archivo de temporadas
// (season_archive), que la app rellena sola cuando acaba cada competición: no hay nada que repartir a mano.
export type Trophy = { season: number; competition: string };

type ArchiveRow = { competition: string; season: number; player_id: string; points: number };

// Gana quien más puntos tiene al cerrar la temporada. Si hay empate arriba, copa para todos los empatados
// (el archivo desempata por orden alfabético y eso no sería justo con un trofeo). Una temporada sin puntos
// para nadie no da copa. Las copas de cada jugador, de la más reciente a la más antigua.
export function trophiesFromArchive(rows: ArchiveRow[]): Record<string, Trophy[]> {
  const groups = new Map<string, ArchiveRow[]>();
  for (const r of rows) {
    const key = `${r.competition}|${r.season}`;
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }
  const out: Record<string, Trophy[]> = {};
  for (const list of groups.values()) {
    const top = Math.max(...list.map((r) => r.points));
    if (top <= 0) continue;
    for (const r of list) {
      if (r.points !== top) continue;
      (out[r.player_id] ??= []).push({ season: r.season, competition: r.competition });
    }
  }
  const order = (code: string) => {
    const i = COMPETITIONS.findIndex((c) => c.code === code);
    return i < 0 ? COMPETITIONS.length : i;
  };
  for (const list of Object.values(out)) {
    list.sort((a, b) => b.season - a.season || order(a.competition) - order(b.competition));
  }
  return out;
}
