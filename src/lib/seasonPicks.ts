// Predicciones de temporada: lógica pura (sin base de datos), compartida por servidor y navegador.

import { DEFAULT_AWARD_POINTS, DEFAULT_SCORING, type ScoringConfig } from './scoringConfig';

// ---------- Tramos clave de la clasificación ----------

export type ZoneKey = 'champions' | 'europa' | 'conference' | 'relegation';
export type Zones = Record<ZoneKey, [number, number]>;

// Valores habituales de La Liga. El admin puede ajustarlos al final de temporada
// (por ejemplo, si España consigue una quinta plaza de Champions o cambia el reparto europeo).
export const DEFAULT_ZONES: Zones = {
  champions: [1, 4],
  europa: [5, 6],
  conference: [7, 7],
  relegation: [18, 20],
};

export const ZONE_ORDER: ZoneKey[] = ['champions', 'europa', 'conference', 'relegation'];

export const ZONE_LABEL: Record<ZoneKey, string> = {
  champions: 'Champions*',
  europa: 'Europa League*',
  conference: 'Conference',
  relegation: 'Descenso',
};

// Puntos
// Valores por defecto: cada pandilla puede definir los suyos (scoringConfig.ts). Las funciones de abajo reciben su configuración.
export const PTS_EXACT = DEFAULT_SCORING.seasonExact; // equipo en su posición exacta (fuera de tramos clave)
export const PTS_ZONE = DEFAULT_SCORING.seasonZone; // equipo dentro del tramo clave correcto, pero en otra posición
export const PTS_ZONE_EXACT = DEFAULT_SCORING.seasonZoneExact; // equipo en su posición exacta dentro de un tramo clave (en total, no se suma a lo anterior)

export function normalizeZones(raw: unknown, teamCount = 20): Zones {
  const out: Zones = { ...DEFAULT_ZONES };
  if (raw && typeof raw === 'object') {
    for (const k of ZONE_ORDER) {
      const v = (raw as Record<string, unknown>)[k];
      if (Array.isArray(v) && v.length === 2) {
        const a = Math.round(Number(v[0]));
        const b = Math.round(Number(v[1]));
        if (Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b >= a && b <= teamCount) out[k] = [a, b];
      }
    }
  }
  return out;
}

// Si una configuración se solapa (dos tramos con la misma posición), gana el primero de ZONE_ORDER.
export function zoneOf(pos: number, zones: Zones): ZoneKey | null {
  for (const k of ZONE_ORDER) {
    const [a, b] = zones[k];
    if (pos >= a && pos <= b) return k;
  }
  return null;
}

// ---------- Premios de jugadores ----------

export type AwardDef = { key: string; label: string; group: 'liga' | 'champions' | 'mundial'; pts: number; goalkeeper?: boolean };

export const AWARDS: AwardDef[] = [
  { key: 'liga_pichichi', label: 'Pichichi', group: 'liga', pts: DEFAULT_AWARD_POINTS.liga_pichichi },
  { key: 'liga_asistente', label: 'Máximo asistente', group: 'liga', pts: DEFAULT_AWARD_POINTS.liga_asistente },
  { key: 'liga_zamora', label: 'Zamora', group: 'liga', pts: DEFAULT_AWARD_POINTS.liga_zamora, goalkeeper: true },
  { key: 'champions_pichichi', label: 'Máximo goleador', group: 'champions', pts: DEFAULT_AWARD_POINTS.champions_pichichi },
  { key: 'champions_asistente', label: 'Máximo asistente', group: 'champions', pts: DEFAULT_AWARD_POINTS.champions_asistente },
  { key: 'champions_portero', label: 'Mejor portero', group: 'champions', pts: DEFAULT_AWARD_POINTS.champions_portero, goalkeeper: true },
  { key: 'bota_oro', label: 'Bota de Oro', group: 'mundial', pts: DEFAULT_AWARD_POINTS.bota_oro },
  { key: 'mvp', label: 'MVP de la temporada', group: 'mundial', pts: DEFAULT_AWARD_POINTS.mvp },
];

export type ChampionsPickDef = { key: string; label: string; pts: number };
export const CHAMPIONS_PICKS: ChampionsPickDef[] = [
  { key: 'champions_finalista1', label: 'Finalista 1', pts: DEFAULT_SCORING.finalist },
  { key: 'champions_finalista2', label: 'Finalista 2', pts: DEFAULT_SCORING.finalist },
  { key: 'champions_campeon', label: 'Campeón', pts: DEFAULT_SCORING.champion },
];
// Campeón y el otro finalista; no se suman los puntos de finalista por el campeón
export const championsMaxPoints = (cfg: ScoringConfig = DEFAULT_SCORING): number => cfg.champion + cfg.finalist;
export const CHAMPIONS_MAX_POINTS = championsMaxPoints();

// Los premios y los picks de la Champions con los puntos de una pandilla (lo que se manda al navegador)
export const awardsFor = (cfg: ScoringConfig): AwardDef[] => AWARDS.map((a) => ({ ...a, pts: cfg.awards[a.key] ?? a.pts }));
export const championsPicksFor = (cfg: ScoringConfig): ChampionsPickDef[] =>
  CHAMPIONS_PICKS.map((p) => ({ ...p, pts: p.key === 'champions_campeon' ? cfg.champion : cfg.finalist }));

export const CHAMPIONS_RESULT_KEYS = ['champions_campeon', 'champions_finalistas'] as const;
export const AWARD_RESULT_KEYS = [...AWARDS.map((a) => a.key), ...CHAMPIONS_RESULT_KEYS];

export const AWARD_GROUP_LABEL: Record<AwardDef['group'], string> = {
  liga: 'La Liga',
  champions: 'Champions League',
  mundial: 'Mundial',
};

export const INDIVIDUAL_AWARD_KEYS = AWARDS.map((a) => a.key);
export const AWARD_KEYS = [...INDIVIDUAL_AWARD_KEYS, ...CHAMPIONS_PICKS.map((a) => a.key)];

// ---------- Nombres ----------

function tokens(s: string): string[] {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean);
}

export function cleanName(s: unknown, max = 60): string {
  return typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

// Dos escrituras de un mismo jugador: sin tildes ni mayúsculas, y vale que una sea parte de la otra
// ("Mbappé" = "Kylian Mbappé"). Una sola palabra tiene que tener al menos 4 letras para contar.
export function sameName(a: string, b: string): boolean {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.length || !tb.length) return false;
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  if (short.length === 1 && short[0].length < 4) return short[0] === long.join('');
  return short.every((t) => long.includes(t));
}

// Para equipos: igualdad exacta una vez normalizado ("Atlético" no vale por "Atlético de Madrid" salvo que sean iguales)
export function sameTeam(a: string, b: string): boolean {
  return tokens(a).join('') === tokens(b).join('');
}

// ---------- Unificar nombres de jugadores ----------
// La gente escribe "Yamal", "Lamine" o "Lamine Yamal". Para ver lo de todos junto y para elegir ganadores
// agrupamos esas escrituras. El admin puede corregir la agrupación (se guarda como "alias").

export type Aliases = Record<string, string>; // lo que escribieron (normalizado) -> nombre unificado

export const nameKey = (s: string): string => tokens(s).join(' ');

export type NameVariant = { key: string; text: string; count: number };

function pretty(s: string): string {
  const letters = s.replace(/[^\p{L}]/gu, '');
  if (!letters || (letters !== letters.toLowerCase() && letters !== letters.toUpperCase())) return s;
  return s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());
}

// Escrituras distintas (sin tildes ni mayúsculas) con la forma más usada y cuántas veces aparece
export function variantsOf(names: string[]): NameVariant[] {
  const by = new Map<string, Map<string, number>>();
  for (const raw of names) {
    const text = cleanName(raw);
    const key = nameKey(text);
    if (!key) continue;
    const spellings = by.get(key) ?? new Map<string, number>();
    spellings.set(text, (spellings.get(text) ?? 0) + 1);
    by.set(key, spellings);
  }
  const hasCaps = (t: string) => (/\p{Lu}/u.test(t) ? 1 : 0);
  return [...by]
    .map(([key, spellings]) => {
      const best = [...spellings].sort((a, b) => b[1] - a[1] || hasCaps(b[0]) - hasCaps(a[0]))[0][0];
      return { key, text: pretty(best), count: [...spellings.values()].reduce((x, y) => x + y, 0) };
    })
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'es'));
}

// Propuesta automática: mismas reglas que la puntuación (sameName). Se queda con el nombre más completo.
export function autoCanonical(variants: NameVariant[]): Record<string, string> {
  const parent = variants.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < variants.length; i++) {
    for (let j = i + 1; j < variants.length; j++) {
      if (sameName(variants[i].text, variants[j].text)) parent[find(j)] = find(i);
    }
  }
  const best = new Map<number, NameVariant>();
  const score = (v: NameVariant) => [tokens(v.text).length, v.text.length, v.count];
  const better = (a: NameVariant, b: NameVariant) => {
    const sa = score(a);
    const sb = score(b);
    for (let i = 0; i < sa.length; i++) if (sa[i] !== sb[i]) return sa[i] > sb[i];
    return false;
  };
  variants.forEach((v, i) => {
    const root = find(i);
    const cur = best.get(root);
    if (!cur || better(v, cur)) best.set(root, v);
  });
  const out: Record<string, string> = {};
  variants.forEach((v, i) => (out[v.key] = best.get(find(i))!.text));
  return out;
}

// Nombre unificado de cada escritura: lo que haya fijado el admin y, si no, la propuesta automática
export function resolveNames(variants: NameVariant[], aliases?: Aliases | null): Record<string, string> {
  const auto = autoCanonical(variants);
  const out: Record<string, string> = {};
  for (const v of variants) out[v.key] = cleanName(aliases?.[v.key]) || auto[v.key];
  return out;
}

export type NameCluster = { id: string; name: string; keys: string[] };

export function clustersFrom(variants: NameVariant[], resolved: Record<string, string>): NameCluster[] {
  const byName = new Map<string, NameCluster>();
  for (const v of variants) {
    const name = resolved[v.key] ?? v.text;
    const c = byName.get(name) ?? { id: `c${byName.size}`, name, keys: [] };
    c.keys.push(v.key);
    byName.set(name, c);
  }
  return [...byName.values()];
}

// Si un grupo se llamaba como la escritura que se va, pasa a llamarse como la mejor de las que se quedan
// (si no, "Nico Williams" seguiría unificado como "Iñaki Williams" al separar a este último).
function renameAfterLeave(c: NameCluster, leftKey: string, variants: NameVariant[]): NameCluster {
  if (!c.keys.length || nameKey(c.name) !== leftKey) return c;
  const byKey = new Map(variants.map((v) => [v.key, v]));
  const rest = c.keys.map((k) => byKey.get(k)).filter((v): v is NameVariant => !!v);
  if (!rest.length) return c;
  rest.sort((a, b) => tokens(b.text).length - tokens(a.text).length || b.text.length - a.text.length || b.count - a.count);
  return { ...c, name: rest[0].text };
}

export function moveVariant(clusters: NameCluster[], key: string, toId: string, variants: NameVariant[]): NameCluster[] {
  return clusters
    .map((c) => {
      const keys = c.keys.filter((k) => k !== key);
      if (c.id === toId) return { ...c, keys: [...keys, key] };
      return c.keys.includes(key) ? renameAfterLeave({ ...c, keys }, key, variants) : { ...c, keys };
    })
    .filter((c) => c.keys.length > 0);
}

export function separateVariant(clusters: NameCluster[], key: string, text: string, variants: NameVariant[]): NameCluster[] {
  const rest = clusters
    .map((c) => (c.keys.includes(key) ? renameAfterLeave({ ...c, keys: c.keys.filter((k) => k !== key) }, key, variants) : c))
    .filter((c) => c.keys.length > 0);
  return [...rest, { id: `s:${key}`, name: text, keys: [key] }];
}

export function renameCluster(clusters: NameCluster[], id: string, name: string): NameCluster[] {
  return clusters.map((c) => (c.id === id ? { ...c, name } : c));
}

export function buildAliases(clusters: NameCluster[], variants: NameVariant[]): Aliases {
  const text = new Map(variants.map((v) => [v.key, v.text]));
  const out: Aliases = {};
  for (const c of clusters) for (const k of c.keys) out[k] = cleanName(c.name) || text.get(k) || k;
  return out;
}

// ---------- Clasificación media de La Liga ----------

export type AvgRow = { team: string; avg: number; median: number; min: number; max: number; firsts: number; n: number };

// Posición media de cada equipo según las clasificaciones de todos. Arriba, la media más baja;
// si empatan, la mediana, luego la mejor posición y, por último, el nombre.
export function averageRanking(rankings: string[][], teams: string[]): AvgRow[] {
  const keyOf = (t: string) => tokens(t).join('');
  const positions = new Map<string, number[]>(teams.map((t) => [keyOf(t), []]));
  for (const r of rankings) r.forEach((t, i) => positions.get(keyOf(t))?.push(i + 1));
  const median = (a: number[]) => {
    const s = [...a].sort((x, y) => x - y);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  return teams
    .map((team) => {
      const a = positions.get(keyOf(team)) ?? [];
      if (!a.length) return null;
      return {
        team,
        avg: a.reduce((x, y) => x + y, 0) / a.length,
        median: median(a),
        min: Math.min(...a),
        max: Math.max(...a),
        firsts: a.filter((x) => x === 1).length,
        n: a.length,
      };
    })
    .filter((r): r is AvgRow => !!r)
    .sort((x, y) => x.avg - y.avg || x.median - y.median || x.min - y.min || x.team.localeCompare(y.team, 'es'));
}

// ---------- Puntos ----------

export type TeamScore = {
  team: string;
  predPos: number;
  actualPos: number | null;
  pts: number;
  kind: 'exact' | 'zone' | 'miss';
  zone: ZoneKey | null; // tramo clave en el que la había puesto el jugador
};

export function scoreRanking(pred: string[] | null | undefined, actual: string[] | null | undefined, zones: Zones, cfg: ScoringConfig = DEFAULT_SCORING) {
  const rows: TeamScore[] = [];
  let points = 0;
  if (!pred?.length || !actual?.length) return { points, rows };
  pred.forEach((team, i) => {
    const predPos = i + 1;
    const idx = actual.findIndex((t) => sameTeam(t, team));
    const actualPos = idx >= 0 ? idx + 1 : null;
    const zone = zoneOf(predPos, zones);
    let pts = 0;
    let kind: TeamScore['kind'] = 'miss';
    if (actualPos === predPos) {
      pts = zone ? cfg.seasonZoneExact : cfg.seasonExact;
      kind = 'exact';
    } else if (actualPos != null && zone && zoneOf(actualPos, zones) === zone) {
      pts = cfg.seasonZone;
      kind = 'zone';
    }
    points += pts;
    rows.push({ team, predPos, actualPos, pts, kind, zone });
  });
  return { points, rows };
}

export type AwardScore = { key: string; pick: string; pts: number; hit: boolean; decided: boolean };

export function scoreAwards(
  picks: Record<string, string> | null | undefined,
  winners: Record<string, string[]> | null | undefined,
  aliases?: Aliases | null,
  cfg: ScoringConfig = DEFAULT_SCORING
) {
  const rows: AwardScore[] = [];
  let points = 0;
  for (const a of AWARDS) {
    const pick = cleanName(picks?.[a.key]);
    const w = (winners?.[a.key] ?? []).filter(Boolean);
    const decided = w.length > 0;
    // Si el admin unificó este nombre, cuenta el nombre unificado (así "Williams" puede ser Nico o Iñaki a propósito)
    const effective = aliases?.[nameKey(pick)] || pick;
    const hit = !!pick && decided && w.some((x) => sameName(effective, x));
    const pts = hit ? (cfg.awards[a.key] ?? a.pts) : 0;
    points += pts;
    rows.push({ key: a.key, pick, pts, hit, decided });
  }
  return { points, rows };
}

export function scoreChampions(picks: Record<string, string> | null | undefined, winners: Record<string, string[]> | null | undefined, cfg: ScoringConfig = DEFAULT_SCORING) {
  const finalists = (winners?.champions_finalistas ?? []).filter(Boolean);
  const champions = (winners?.champions_campeon ?? []).filter(Boolean);
  const championPick = cleanName(picks?.champions_campeon);
  const championHit = !!championPick && champions.some((team) => sameTeam(championPick, team));
  const rows = CHAMPIONS_PICKS.map((p) => {
    const pick = cleanName(picks?.[p.key]);
    const actual = p.key === 'champions_campeon' ? champions : finalists;
    const decided = actual.length > 0;
    const hit = !!pick && decided && actual.some((team) => sameTeam(pick, team));
    const duplicateChampionCredit = p.key.startsWith('champions_finalista') && championHit && sameTeam(pick, championPick);
    const pts = p.key === 'champions_campeon' ? (championHit ? cfg.champion : 0) : hit && !duplicateChampionCredit ? cfg.finalist : 0;
    return { key: p.key, pick, pts, hit, decided };
  });
  return { points: rows.reduce((sum, row) => sum + row.pts, 0), rows };
}

export function maxPoints(zones: Zones, teamCount = 20, cfg: ScoringConfig = DEFAULT_SCORING): { ranking: number; awards: number; total: number } {
  let ranking = 0;
  for (let p = 1; p <= teamCount; p++) ranking += zoneOf(p, zones) ? cfg.seasonZoneExact : cfg.seasonExact;
  const awards = AWARDS.reduce((s, a) => s + (cfg.awards[a.key] ?? a.pts), 0) + championsMaxPoints(cfg);
  return { ranking, awards, total: ranking + awards };
}

// ---------- Plazo ----------

// Plazo de este año: viernes 6 de noviembre de 2026 a las 21:00 (hora de Madrid, CET = UTC+1).
// En el resto de años cierra 1 minuto antes de que empiece la jornada 1 (ver seasonPicksServer.ts),
// salvo que el admin fije otra hora.
export const DEFAULT_DEADLINES: Record<number, string> = {
  2026: '2026-11-06T21:00:00+01:00',
};

export const TZ = 'Europe/Madrid';

export function fmtDeadline(iso: string): string {
  return new Date(iso).toLocaleString('es-ES', {
    timeZone: TZ,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function fmtShort(iso: string): string {
  return new Date(iso).toLocaleString('es-ES', {
    timeZone: TZ,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function untilText(ms: number): string {
  if (ms <= 0) return 'ya';
  const m = Math.floor(ms / 60_000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  if (d >= 1) return `${d} d ${h} h`;
  if (h >= 1) return `${h} h ${mm} min`;
  return `${Math.max(1, mm)} min`;
}

// Pasar el valor de un <input type="datetime-local"> (hora de Madrid) a ISO UTC, y al revés.
export function madridLocalToIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  // Probamos los dos desfases posibles de Madrid (+1 y +2) y nos quedamos con el que, al volver, da la misma hora
  for (const off of [1, 2]) {
    const t = Date.UTC(y, mo - 1, d, h - off, mi);
    if (isoToMadridLocal(new Date(t).toISOString()) === `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`) return new Date(t).toISOString();
  }
  return new Date(Date.UTC(y, mo - 1, d, h - 1, mi)).toISOString();
}

export function isoToMadridLocal(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`;
}

// ---------- Jugador medio: lo más repetido ----------

export type CommonPick = { key: string; names: string[]; count: number; pts: number; max: number; decided: boolean };

// Por cada premio, el nombre más elegido (si hay empate se guardan todos y vale cualquiera de ellos).
// En la Champions tienen que ser dos finalistas y un campeón: los empates se deshacen por votos a campeón y luego por nombre.
export function commonPicks(
  all: Record<string, string>[],
  winners: Record<string, string[]>,
  aliases: Aliases,
  cfg: ScoringConfig = DEFAULT_SCORING
) {
  const resolved = resolveNames(
    variantsOf(all.flatMap((a) => INDIVIDUAL_AWARD_KEYS.map((k) => a[k]).filter(Boolean))),
    aliases
  );
  const tally = (names: string[]) => {
    const m = new Map<string, { name: string; n: number }>();
    for (const name of names) {
      const k = nameKey(name);
      if (!k) continue;
      m.set(k, { name, n: (m.get(k)?.n ?? 0) + 1 });
    }
    return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'es'));
  };

  const awards: CommonPick[] = AWARDS.map((a) => {
    const votes = tally(
      all.map((p) => cleanName(p[a.key])).filter(Boolean).map((x) => resolved[nameKey(x)] ?? x)
    );
    const count = votes[0]?.n ?? 0;
    const names = votes.filter((v) => v.n === count).map((v) => v.name);
    const w = (winners[a.key] ?? []).filter(Boolean);
    const max = cfg.awards[a.key] ?? a.pts;
    const hit = names.some((n) => w.some((x) => sameName(n, x)));
    return { key: a.key, names, count, pts: hit ? max : 0, max, decided: w.length > 0 };
  });

  const champVotes = tally(all.map((p) => cleanName(p.champions_campeon)));
  const asChamp = new Map(champVotes.map((v) => [nameKey(v.name), v.n]));
  const finalVotes = tally(
    all.flatMap((p) => [cleanName(p.champions_finalista1), cleanName(p.champions_finalista2)])
  ).sort((a, b) => b.n - a.n || (asChamp.get(nameKey(b.name)) ?? 0) - (asChamp.get(nameKey(a.name)) ?? 0));
  const finalists = finalVotes.slice(0, 2);
  // El campeón del jugador medio sale de entre sus dos finalistas, igual que para cualquiera
  const champion = [...finalists].sort((a, b) => (asChamp.get(nameKey(b.name)) ?? 0) - (asChamp.get(nameKey(a.name)) ?? 0))[0];
  const scored = scoreChampions(
    {
      champions_finalista1: finalists[0]?.name ?? '',
      champions_finalista2: finalists[1]?.name ?? '',
      champions_campeon: champion?.name ?? '',
    },
    winners,
    cfg
  );
  const champions: CommonPick[] = scored.rows.map((r) => ({
    key: r.key,
    names: r.pick ? [r.pick] : [],
    count:
      r.key === 'champions_campeon'
        ? (asChamp.get(nameKey(r.pick)) ?? 0)
        : (finalVotes.find((v) => nameKey(v.name) === nameKey(r.pick))?.n ?? 0),
    pts: r.pts,
    max: r.key === 'champions_campeon' ? cfg.champion : cfg.finalist,
    decided: r.decided,
  }));

  return { awards, champions, points: [...awards, ...champions].reduce((s, r) => s + r.pts, 0) };
}
