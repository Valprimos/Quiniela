import { DEFAULT_SCORING, type ScoringConfig } from './scoringConfig';

export type Pick = '1' | 'X' | '2';

export const OPEN_STATUSES = ['SCHEDULED', 'TIMED'];
export const LIVE_STATUSES = ['IN_PLAY', 'PAUSED', 'LIVE'];

// Resultado ya cerrado (partido terminado): el único que cuenta para los puntos de verdad.
export function resultOf(
  status: string,
  home: number | null,
  away: number | null
): Pick | null {
  if (status !== 'FINISHED' || home == null || away == null) return null;
  return home > away ? '1' : home < away ? '2' : 'X';
}

// Fuente única para los puntos de un pronóstico ya terminado. Cuánto vale cada cosa lo define cada pandilla
// (scoringConfig.ts); sin configuración, lo de siempre: partidos normales, 1 punto por acertar el signo;
// Pleno al 15, 3 puntos solo por acertar el marcador.
// Partido especial: se elige UNA de las dos jugadas. Con marcador exacto (3 puntos, o 0 si se falla)
// no hay 1X2; sin marcador, 1 punto por acertar el signo.
export function pointsForPrediction(input: {
  result: Pick | null;
  pick: string | null;
  isPleno: boolean;
  isSpecial?: boolean;
  homeScore: number | null;
  awayScore: number | null;
  plenoHome: number | null;
  plenoAway: number | null;
  scoring?: ScoringConfig;
}): number {
  const { result, pick, isPleno, isSpecial = false, homeScore, awayScore, plenoHome, plenoAway, scoring = DEFAULT_SCORING } = input;
  if (result == null) return 0;
  const exact = plenoHome === homeScore && plenoAway === awayScore;
  if (isPleno) return exact ? scoring.pleno : 0;
  if (isSpecial && plenoHome != null && plenoAway != null) return exact ? scoring.specialExact : 0;
  if (pick !== result) return 0;
  return isSpecial ? scoring.specialSign : scoring.sign;
}

// Máximo de puntos que daba ese pronóstico (para el % de cada jugador)
export function maxPointsFor(input: { isPleno: boolean; isSpecial?: boolean; plenoHome: number | null; scoring?: ScoringConfig }): number {
  const scoring = input.scoring ?? DEFAULT_SCORING;
  if (input.isPleno) return scoring.pleno;
  if (input.isSpecial === true) return input.plenoHome != null ? scoring.specialExact : scoring.specialSign;
  return scoring.sign;
}

// Resultado "en vivo": lo mismo, pero también vale con el marcador de un partido en juego.
// Se usa solo para pintar la pantalla mientras se juega; nunca para guardar puntos reales.
export function liveResultOf(
  status: string,
  home: number | null,
  away: number | null
): Pick | null {
  const closed = resultOf(status, home, away);
  if (closed) return closed;
  if (!LIVE_STATUSES.includes(status) || home == null || away == null) return null;
  return home > away ? '1' : home < away ? '2' : 'X';
}

export function isLocked(
  status: string,
  utcDate: string,
  adminLocked = false
): boolean {
  return adminLocked || new Date(utcDate).getTime() <= Date.now() || !OPEN_STATUSES.includes(status);
}
