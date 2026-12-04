export type CompetitionCode = 'PD' | 'CL';

export type CompetitionDef = {
  code: CompetitionCode;
  apiCode: string; // código en football-data.org
  name: string;
  short: string;
  logo: string; // emblema de la competición (archivo propio en /public/logos)
  knockout?: boolean; // tiene eliminatorias: la temporada no acaba hasta que se juega la Final
};

export const COMPETITIONS: CompetitionDef[] = [
  { code: 'PD', apiCode: 'PD', name: 'La Liga', short: 'La Liga', logo: '/logos/laliga.png' },
  { code: 'CL', apiCode: 'CL', name: 'Champions League', short: 'Champions', logo: '/logos/champions.png', knockout: true },
];

// Partidos especiales (p. ej. un cruce de Copa). No es una competición con jornadas: no se sincroniza
// con football-data.org, no tiene pestaña propia y sus partidos los crea a mano un administrador general.
// Sus puntos solo suman en la clasificación combinada (y se desglosan ahí).
export const SPECIAL_COMPETITION = 'ESP';
export const SPECIAL_NAME = 'Partidos especiales';
// Un partido especial se oculta solo unas horas DESPUÉS DE TERMINAR (por defecto 24 h) o a mano. Mientras
// no termine, se ve siempre (salvo que se oculte a mano). Los puntos se conservan en la clasificación.
export const SPECIAL_DEFAULT_HIDE_HOURS = 24;
export type SpecialExtra = { special_hidden?: boolean | null; special_hide_hours?: number | null; finished_at?: string | null };

export function specialVisible(m: { utc_date: string; finished: boolean }, extra: SpecialExtra | undefined, now: number): boolean {
  if (extra?.special_hidden) return false;
  if (!m.finished) return true;
  const hours = extra?.special_hide_hours ?? SPECIAL_DEFAULT_HIDE_HOURS;
  if (hours <= 0) return true; // 0 = no ocultarlo solo
  // Sin hora de final guardada, se estima: empezó + 3 h
  const end = extra?.finished_at ? new Date(extra.finished_at).getTime() : new Date(m.utc_date).getTime() + 3 * 3600e3;
  return now < end + hours * 3600e3;
}

export function competitionDef(code: string): CompetitionDef {
  return COMPETITIONS.find((c) => c.code === code) ?? COMPETITIONS[0];
}

export function isCompetitionCode(v: unknown): v is CompetitionCode {
  return typeof v === 'string' && COMPETITIONS.some((c) => c.code === v);
}

// El panel de admin también trabaja con los partidos especiales (ESP), que no son una competición de la app
export function isAdminCompetition(v: unknown): v is CompetitionCode | 'ESP' {
  return isCompetitionCode(v) || v === 'ESP';
}

// Fases de la Champions sin número de jornada (fase de liguilla = 1-8, esto es para
// las eliminatorias de después). El orden es aproximado; solo se usa para ordenar
// y para pintar una etiqueta, nunca para las jornadas de Primera.
export const KNOCKOUT_STAGE_ORDER = [
  'PLAYOFFS',
  'LAST_16',
  'ROUND_OF_16',
  'QUARTER_FINALS',
  'SEMI_FINALS',
  'FINAL',
];

export const STAGE_LABEL: Record<string, string> = {
  LEAGUE_STAGE: 'Fase de liga',
  GROUP_STAGE: 'Fase de grupos',
  PLAYOFFS: 'Playoff',
  LAST_16: 'Octavos de final',
  ROUND_OF_16: 'Octavos de final',
  QUARTER_FINALS: 'Cuartos de final',
  SEMI_FINALS: 'Semifinales',
  FINAL: 'Final',
};
