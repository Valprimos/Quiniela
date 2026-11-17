// Cómo luce la vitrina de cada jugador. Es lo único que se personaliza; las copas salen siempre del archivo de
// temporadas. Las opciones son una lista cerrada (nada de colores ni textos libres, salvo el lema de la placa).
export const WOODS = [
  { id: 'nogal', label: 'Nogal', file: '/vitrina/madera.jpg' },
  { id: 'roble', label: 'Roble', file: '/vitrina/madera-roble.jpg' },
  { id: 'caoba', label: 'Caoba', file: '/vitrina/madera-caoba.jpg' },
  { id: 'cerezo', label: 'Cerezo', file: '/vitrina/madera-cerezo.jpg' },
  { id: 'ebano', label: 'Ébano', file: '/vitrina/madera-ebano.jpg' },
] as const;

// Fondo de terciopelo: 'auto' usa el color de cada jugador (el de sus iniciales); el resto, un tono fijo
export const WALLS = [
  { id: 'auto', label: 'Mi color', hue: null, sat: 34 },
  { id: 'burdeos', label: 'Burdeos', hue: 346, sat: 46 },
  { id: 'esmeralda', label: 'Esmeralda', hue: 152, sat: 42 },
  { id: 'zafiro', label: 'Zafiro', hue: 218, sat: 46 },
  { id: 'purpura', label: 'Púrpura', hue: 276, sat: 40 },
  { id: 'ambar', label: 'Ámbar', hue: 34, sat: 48 },
  { id: 'grafito', label: 'Grafito', hue: 210, sat: 7 },
] as const;

export const LIGHTS = [
  { id: 'calida', label: 'Cálida', beam: '#fff1c8', haze: '#ffeab8', led: '#fff8e6', glow: '#ffe3b0' },
  { id: 'fria', label: 'Fría', beam: '#dcefff', haze: '#cfe6ff', led: '#f2f9ff', glow: '#cfe6ff' },
  { id: 'dorada', label: 'Dorada', beam: '#ffd98a', haze: '#ffcf73', led: '#ffe8b8', glow: '#ffcf73' },
] as const;

// Escudo de la cornisa: el de Valprimos o tu foto
export const CRESTS = [
  { id: 'valprimos', label: 'Valprimos' },
  { id: 'foto', label: 'Mi foto' },
] as const;

export type WoodId = (typeof WOODS)[number]['id'];
export type WallId = (typeof WALLS)[number]['id'];
export type LightId = (typeof LIGHTS)[number]['id'];
export type CrestId = (typeof CRESTS)[number]['id'];

export type CabinetStyle = { wood: WoodId; wall: WallId; light: LightId; crest: CrestId; motto: string };

export const DEFAULT_STYLE: CabinetStyle = { wood: 'nogal', wall: 'auto', light: 'calida', crest: 'valprimos', motto: '' };
export const MOTTO_MAX = 22;

// El lema se graba con las letras de la copa: solo A-Z, cifras, barra y espacios (sin acentos)
export function cleanMotto(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9/ ]/g, '')
    .replace(/\s+/g, ' ')
    .trimStart()
    .slice(0, MOTTO_MAX)
    .trimEnd();
}

const pick = <T extends { id: string }>(list: readonly T[], v: unknown, fallback: T['id']): T['id'] =>
  list.find((o) => o.id === v)?.id ?? fallback;

// Deja pasar solo valores conocidos (sirve igual para lo que llega al servidor que para lo que sale de la base)
export function sanitizeStyle(raw: unknown): CabinetStyle {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    wood: pick(WOODS, r.wood, DEFAULT_STYLE.wood),
    wall: pick(WALLS, r.wall, DEFAULT_STYLE.wall),
    light: pick(LIGHTS, r.light, DEFAULT_STYLE.light),
    crest: pick(CRESTS, r.crest, DEFAULT_STYLE.crest),
    motto: cleanMotto(r.motto),
  };
}

export const sameStyle = (a: CabinetStyle, b: CabinetStyle) =>
  a.wood === b.wood && a.wall === b.wall && a.light === b.light && a.crest === b.crest && a.motto === b.motto;
