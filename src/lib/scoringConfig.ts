// Reglas de puntuación que define cada pandilla (lógica pura, compartida por servidor y navegador).
// Los valores por defecto son los de siempre: 1 por el 1X2, 3 por el marcador exacto, etc.
// Si una pandilla no ha cambiado nada (o aún no existe la tabla), se usan estos.

export type ScoringConfig = {
  // Partidos
  sign: number; // acertar el 1X2 en un partido normal
  pleno: number; // Pleno al 15: acertar el marcador exacto
  specialSign: number; // partido especial: acertar el 1X2
  specialExact: number; // partido especial: acertar el marcador exacto
  // Predicciones de temporada: clasificación de La Liga
  seasonExact: number; // equipo en su posición exacta (fuera de tramos clave)
  seasonZone: number; // equipo dentro del tramo clave correcto, pero en otra posición
  seasonZoneExact: number; // equipo en su posición exacta dentro de un tramo clave (en total, no se suma a lo anterior)
  // Predicciones de temporada: premios y final de la Champions
  awards: Record<string, number>; // un valor por premio (clave de AWARDS)
  finalist: number; // cada finalista de la Champions acertado
  champion: number; // campeón de la Champions acertado (en total por su equipo, no se suma al de finalista)
};

export const DEFAULT_AWARD_POINTS: Record<string, number> = {
  liga_pichichi: 3,
  liga_asistente: 3,
  liga_zamora: 3,
  champions_pichichi: 3,
  champions_asistente: 3,
  champions_portero: 3,
  bota_oro: 5,
  mvp: 5,
};

export const DEFAULT_SCORING: ScoringConfig = {
  sign: 1,
  pleno: 3,
  specialSign: 1,
  specialExact: 3,
  seasonExact: 3,
  seasonZone: 3,
  seasonZoneExact: 5,
  awards: DEFAULT_AWARD_POINTS,
  finalist: 3,
  champion: 5,
};

export const MAX_POINTS_PER_ITEM = 99;

type NumericKey = Exclude<keyof ScoringConfig, 'awards'>;
export const NUMERIC_KEYS: NumericKey[] = [
  'sign',
  'pleno',
  'specialSign',
  'specialExact',
  'seasonExact',
  'seasonZone',
  'seasonZoneExact',
  'finalist',
  'champion',
];

const validPoints = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_POINTS_PER_ITEM;

// Lee una configuración guardada o recibida: lo que falte o no sea válido se queda con su valor por defecto.
export function normalizeScoring(raw: unknown): ScoringConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out: ScoringConfig = { ...DEFAULT_SCORING, awards: { ...DEFAULT_AWARD_POINTS } };
  for (const k of NUMERIC_KEYS) if (validPoints(src[k])) out[k] = src[k] as number;
  const awards = src.awards && typeof src.awards === 'object' ? (src.awards as Record<string, unknown>) : {};
  for (const k of Object.keys(DEFAULT_AWARD_POINTS)) if (validPoints(awards[k])) out.awards[k] = awards[k] as number;
  return out;
}

// Para guardar lo que envía un admin: aquí no se corrige en silencio, se rechaza lo que no sea un entero de 0 a 99.
export function validateScoring(raw: unknown): { ok: true; scoring: ScoringConfig } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'Faltan los puntos.' };
  const src = raw as Record<string, unknown>;
  for (const k of NUMERIC_KEYS) {
    if (src[k] !== undefined && !validPoints(src[k])) return { ok: false, error: `Los puntos tienen que ser un número entero de 0 a ${MAX_POINTS_PER_ITEM}.` };
  }
  if (src.awards !== undefined) {
    if (!src.awards || typeof src.awards !== 'object') return { ok: false, error: 'Los puntos de los premios no son válidos.' };
    for (const [k, v] of Object.entries(src.awards as Record<string, unknown>)) {
      if (!(k in DEFAULT_AWARD_POINTS)) return { ok: false, error: 'Hay un premio que no existe.' };
      if (!validPoints(v)) return { ok: false, error: `Los puntos tienen que ser un número entero de 0 a ${MAX_POINTS_PER_ITEM}.` };
    }
  }
  return { ok: true, scoring: normalizeScoring(raw) };
}

export function sameScoring(a: ScoringConfig, b: ScoringConfig): boolean {
  return NUMERIC_KEYS.every((k) => a[k] === b[k]) && Object.keys(DEFAULT_AWARD_POINTS).every((k) => a.awards[k] === b.awards[k]);
}

// Texto corto para las frases de la app: "1 punto" / "3 puntos"
export const pts = (n: number): string => `${n} ${n === 1 ? 'punto' : 'puntos'}`;
