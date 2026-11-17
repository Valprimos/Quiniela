'use client';

import { useEffect, useId, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Trophy } from '@/lib/trophies';
import { competitionDef } from '@/lib/competitions';
import { GLYPHS, GLYPH_CAP, GLYPH_UPM } from '@/lib/trophyGlyphs';
import { DEFAULT_STYLE, LIGHTS, WALLS, WOODS, type CabinetStyle } from '@/lib/cabinet';
import { hueOf, initialsOf } from './Avatar';

// ---------------------------------------------------------------------------------------------
// La vitrina de trofeos de un jugador. Es un único dibujo SVG (se escala a lo ancho del perfil):
// marco de madera, cristal, focos y una copa por cada temporada ganada. Sin copas, la vitrina está
// apagada y llena de telarañas (con araña incluida); en cuanto hay una, se encienden los focos.
// ---------------------------------------------------------------------------------------------

const W = 360;
const FRAME = 20; // grosor de los pilares laterales
const TOP = 62; // cornisa, coronada por el escudo de Valprimos
const BASE = 58; // zócalo, con la placa del jugador
const ROW = 240; // alto de cada balda
const PER_ROW = 3;
const CUP_W = 250; // la copa es la imagen original (public/copa.png), de 250 x 531
const CUP_H = 531;
const S = 0.37; // escala de cada copa en la vitrina (~92 x 196)
const GLASS_W = W - 2 * FRAME;

// Azar con semilla: las telarañas son irregulares, pero siempre las mismas
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Telaraña de rincón (el vértice está en 0,0; se abre hacia x+ e y+): radios, anillos que se descuelgan
// entre radio y radio, y algún hilo suelto
function webPaths(R: number, seed: number): { rays: string; rings: string; loose: string } {
  const rand = rng(seed);
  const RAYS = 6;
  const RINGS = 6;
  const ang = Array.from({ length: RAYS + 1 }, (_, k) => (k * Math.PI) / 2 / RAYS + (k > 0 && k < RAYS ? (rand() - 0.5) * 0.09 : 0));
  const len = ang.map((_, k) => R * (k === 0 || k === RAYS ? 1 : 0.82 + rand() * 0.18));
  const f = (n: number) => n.toFixed(1);
  let rays = '';
  ang.forEach((a, k) => {
    rays += `M0,0L${f(len[k] * Math.cos(a))},${f(len[k] * Math.sin(a))}`;
  });
  let rings = '';
  for (let j = 1; j <= RINGS; j++) {
    const r = (R * j) / (RINGS + 0.4);
    for (let k = 0; k < RAYS; k++) {
      if (rand() < 0.07) continue; // un tramo roto
      const ra = r * (0.97 + rand() * 0.06);
      const rb = r * (0.97 + rand() * 0.06);
      const ax = ra * Math.cos(ang[k]);
      const ay = ra * Math.sin(ang[k]);
      const bx = rb * Math.cos(ang[k + 1]);
      const by = rb * Math.sin(ang[k + 1]);
      const sag = 0.74 + rand() * 0.07; // cuanto más bajo, más se descuelga hacia el vértice
      rings += `M${f(ax)},${f(ay)}Q${f(((ax + bx) / 2) * sag)},${f(((ay + by) / 2) * sag)} ${f(bx)},${f(by)}`;
    }
  }
  let loose = '';
  for (let i = 0; i < 3; i++) {
    const k = 1 + Math.floor(rand() * (RAYS - 1));
    const r = R * (0.5 + rand() * 0.45);
    const x = r * Math.cos(ang[k]);
    const y = r * Math.sin(ang[k]);
    loose += `M${f(x)},${f(y)}q${f((rand() - 0.5) * 8)},${f(10 + rand() * 14)} ${f((rand() - 0.5) * 10)},${f(18 + rand() * 18)}`;
  }
  return { rays, rings, loose };
}



// ---- color propio de cada jugador (el mismo tono que usa la app para sus iniciales) ----
function hsl(h: number, sat: number, light: number): string {
  const a = (sat / 100) * Math.min(light / 100, 1 - light / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = light / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * c).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

// Las letras de la placa solo existen en mayúsculas sin acentos
// Recorta el nombre por palabras enteras para que quepa en la placa
const fitName = (name: string, max: number) => {
  const p = plain(name);
  let out = '';
  for (const w of p.split(' ')) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > max) break;
    out = next;
  }
  return out || p.slice(0, max);
};

const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9/ ]/g, '').replace(/\s+/g, ' ').trim();

// ---- Textos de la copa: letras de Cinzel como trazados (ver src/lib/trophyGlyphs.ts) ----
type Placed = { d: string; x: number; w: number };

function layout(text: string, size: number, tracking: number): { items: Placed[]; width: number } {
  const k = size / GLYPH_UPM;
  const items: Placed[] = [];
  let x = 0;
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (!g) {
      x += size * 0.32 + tracking * size; // espacio
      continue;
    }
    items.push({ d: g.d, x, w: g.w * k });
    x += g.w * k + tracking * size;
  }
  return { items, width: x - tracking * size };
}

// Tamaño con el que el texto ocupa exactamente `width`
function sizeForWidth(text: string, width: number, tracking: number): number {
  const probe = layout(text, GLYPH_UPM, tracking);
  return (width / probe.width) * GLYPH_UPM;
}

// Texto recto, centrado en cx y apoyado en la línea `baseline`. Va grabado: sombra clara debajo.
function Run({ text, cx, baseline, size, tracking = 0.05, fill = '#101012' }: { text: string; cx: number; baseline: number; size: number; tracking?: number; fill?: string }) {
  const { items, width } = layout(text, size, tracking);
  const k = size / GLYPH_UPM;
  const glyphs = items.map((it, i) => (
    <path key={i} d={it.d} transform={`translate(${(cx - width / 2 + it.x).toFixed(2)},${baseline}) scale(${k},${-k})`} />
  ));
  return (
    <g aria-hidden="true">
      <g fill="#fff" opacity="0.65" transform="translate(0,0.9)">
        {glyphs}
      </g>
      <g fill={fill}>{glyphs}</g>
    </g>
  );
}

// Texto en arco (como el "UEFA" de la copa original): sobre una circunferencia de radio R con centro (cx, cy)
function ArcRun({ text, cx, cy, R, size, tracking, fill = '#101012' }: { text: string; cx: number; cy: number; R: number; size: number; tracking: number; fill?: string }) {
  const { items, width } = layout(text, size, tracking);
  const k = size / GLYPH_UPM;
  const start = -width / R / 2;
  return (
    <g fill={fill} aria-hidden="true">
      {items.map((it, i) => {
        const phi = start + (it.x + it.w / 2) / R;
        const px = cx + R * Math.sin(phi);
        const py = cy - R * Math.cos(phi);
        return (
          <path
            key={i}
            d={it.d}
            transform={`translate(${px.toFixed(2)},${py.toFixed(2)}) rotate(${((phi * 180) / Math.PI).toFixed(2)}) translate(${(-it.w / 2).toFixed(2)},0) scale(${k},${-k})`}
          />
        );
      })}
    </g>
  );
}

function arcPath(cx: number, cy: number, R: number, half: number): string {
  const x1 = cx - R * Math.sin(half);
  const x2 = cx + R * Math.sin(half);
  const y = cy - R * Math.cos(half);
  return `M${x1.toFixed(2)},${y.toFixed(2)}A${R},${R} 0 0 1 ${x2.toFixed(2)},${y.toFixed(2)}`;
}

// Geometría de los textos fijos, sobre la imagen de 250 x 531 (donde antes ponía UEFA / INTERTOTO / CUP)
const SPARK = 'M0,-9 L2,-2 L9,0 L2,2 L0,9 L-2,2 L-9,0 L-2,-2 Z';
// Logos de la competición tal cual sobre la copa plateada (el de la Champions, en azul marino)
const CUP_LOGO: Record<string, string> = { PD: '/logos/laliga.png', CL: '/logos/champions-oscuro.png' };
const MID = 125;
const ARC_CY = 378;
const ARC_R = 96;
const ARC_SIZE = 10 / (GLYPH_CAP / GLYPH_UPM); // letras de 10 px de alto
const ARC_TRACK = 0.12;
const ARC_HALF = layout('VALPRIMOS', ARC_SIZE, ARC_TRACK).width / ARC_R / 2 + 0.1;
const MAIN_TRACK = 0.04;
const MAIN_SIZE = Math.min(sizeForWidth('QUINIELA', 146, MAIN_TRACK), 24.5);
const SEASON_SIZE = 17.5;
const COMP_SIZE = 10.5;

const seasonLabel = (season: number) => `${String(season).slice(2)}/${String((season + 1) % 100).padStart(2, '0')}`;

function Web({ R, seed, transform, clip, dur }: { R: number; seed: number; transform: string; clip: string; dur: number }) {
  const w = webPaths(R, seed);
  return (
    <g clipPath={`url(#${clip})`} aria-hidden="true">
      <g transform={transform}>
        <g className="vt-flutter" style={{ animationDuration: `${dur}s` }}>
          <path d={w.rays} className="vt-web-ray" />
          <path d={w.rings} className="vt-web-ring" />
          <path d={w.loose} className="vt-web-ray" />
        </g>
      </g>
    </g>
  );
}

function Spider({ x, y0, drop }: { x: number; y0: number; drop: number }) {
  const y = y0 + drop;
  const legs: string[] = [];
  for (const sd of [-1, 1]) {
    [
      [5, -3.5, 11, -8],
      [6, -0.5, 13, -2],
      [6, 2, 12.5, 6],
      [4.5, 4, 9, 11],
    ].forEach(([ax, ay, bx, by]) => legs.push(`M${x + sd * 2},${y + 1}q${sd * ax},${ay} ${sd * bx},${by}`));
  }
  return (
    <g className="vt-spider-drop" aria-hidden="true">
      <g className="vt-spider">
        <line x1={x} y1={y0 - 160} x2={x} y2={y - 4} className="vt-thread" />
        <path d={legs.join('')} className="vt-legs" />
        <ellipse cx={x} cy={y + 5.5} rx={4.6} ry={5.6} fill="#15110e" />
        <circle cx={x} cy={y - 0.5} r={3} fill="#1c1713" />
        <ellipse cx={x} cy={y + 6.5} rx={1.6} ry={2.4} fill="#7a1f1a" opacity={0.85} />
        <circle cx={x - 1.1} cy={y - 1.2} r={0.6} fill="#fff" />
        <circle cx={x + 1.1} cy={y - 1.2} r={0.6} fill="#fff" />
      </g>
    </g>
  );
}

export default function TrophyCabinet({
  trophies,
  name,
  id: playerId,
  avatar,
  look,
}: {
  trophies: Trophy[];
  name: string;
  id: string;
  avatar: number | null;
  look?: CabinetStyle;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const id = (k: string) => `vt${uid}-${k}`;
  const url = (k: string) => `url(#${id(k)})`;
  const n = trophies.length;
  const rows = Math.max(1, Math.ceil(n / PER_ROW));
  const H = TOP + rows * ROW + BASE;
  const glassX = FRAME;
  const glassY = TOP;
  const glassH = rows * ROW;
  const cupH = CUP_H * S;
  const empty = n === 0;

  // Estilo de la vitrina (el que haya elegido su dueño). 'Mi color' usa el tono que la app da a sus iniciales.
  const st = look ?? DEFAULT_STYLE;
  const woodFile = (WOODS.find((w) => w.id === st.wood) ?? WOODS[0]).file;
  const wallDef = WALLS.find((w) => w.id === st.wall) ?? WALLS[0];
  const lightDef = LIGHTS.find((l) => l.id === st.light) ?? LIGHTS[0];
  const nameHue = hueOf(name);
  const hue = wallDef.hue ?? nameHue;
  const wallTop = hsl(hue, wallDef.sat, 6);
  const wallBottom = hsl(hue, Math.max(wallDef.sat - 4, 3), 15);
  const glow = hsl(hue, wallDef.sat > 20 ? 70 : 8, 52);

  // Con zoom en el móvil se pausan las animaciones: repintar un dibujo tan grande 60 veces por segundo, ampliado,
  // agota la memoria del navegador (era lo que daba el error)
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const check = () => setZoomed(vv.scale > 1.08);
    check();
    vv.addEventListener('resize', check);
    return () => vv.removeEventListener('resize', check);
  }, []);

  const inRow = (r: number) => (n === 0 ? PER_ROW : Math.min(PER_ROW, n - r * PER_ROW));
  const slotX = (r: number, j: number) => glassX + GLASS_W / 2 + (j - (inRow(r) - 1) / 2) * (GLASS_W / PER_ROW);
  const boardY = (r: number) => TOP + (r + 1) * ROW - 13;

  const label = empty ? `Vitrina de trofeos de ${name}: vacía, sin ninguna copa` : `Vitrina de trofeos de ${name}: ${n} ${n === 1 ? 'copa' : 'copas'}`;

  // placa del zócalo
  const plateY = H - BASE + 18;
  const plateH = 22;
  const plateX = 36;
  const plateW = W - 2 * plateX;
  const cameo = { x: 62, y: plateY + plateH / 2 };
  const plateText = st.motto || `VITRINA DE ${fitName(name, 18)}`;
  const plateSize = Math.min(9.6, sizeForWidth(plateText, 148, 0.12));
  const countText = `${n} ${n === 1 ? 'COPA' : 'COPAS'}`;

  // polvo que flota en los focos (o por toda la vitrina, si está vacía y abandonada)
  const motes: { x: number; y: number; r: number; d: number; t: number }[] = [];
  {
    const rand = rng(11 + n);
    for (let r = 0; r < rows; r++) {
      for (let j = 0; j < inRow(r); j++) {
        const cx = slotX(r, j);
        const count = empty ? 4 : 6;
        for (let k = 0; k < count; k++) {
          motes.push({ x: cx + (rand() - 0.5) * 70, y: TOP + r * ROW + 50 + rand() * (ROW - 100), r: 0.7 + rand() * 1.1, d: rand() * 8, t: 6 + rand() * 6 });
        }
      }
    }
  }
  const dentils = Array.from({ length: 24 }, (_, i) => 13 + i * 14.2);
  const midY = glassY + glassH / 2;

  return (
    <div className={zoomed ? 'vt-wrap vt-zoomed' : 'vt-wrap'}>
      <style>{CSS}</style>
      <div className="vt-frame">
      <svg viewBox={`0 0 ${W} ${H}`} className="vt-svg" role="img" aria-label={label}>
        <defs>
          {/* ---- materiales ---- */}
          <pattern id={id('woodH')} patternUnits="userSpaceOnUse" width="256" height="256">
            <image href={woodFile} x="0" y="0" width="256" height="256" preserveAspectRatio="none" />
          </pattern>
          <pattern id={id('woodV')} patternUnits="userSpaceOnUse" width="256" height="256" patternTransform="rotate(90)">
            <image href={woodFile} x="0" y="0" width="256" height="256" preserveAspectRatio="none" />
          </pattern>
          <pattern id={id('velvet')} patternUnits="userSpaceOnUse" width="64" height="64">
            <image href="/vitrina/terciopelo.png" x="0" y="0" width="64" height="64" />
          </pattern>
          <pattern id={id('brushed')} patternUnits="userSpaceOnUse" width="4" height="2.2">
            <rect width="4" height="0.7" fill="#fff" opacity="0.2" />
          </pattern>
          <linearGradient id={id('brass')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff0a8" />
            <stop offset="0.28" stopColor="#e9c25a" />
            <stop offset="0.62" stopColor="#b8861f" />
            <stop offset="1" stopColor="#7d5a12" />
          </linearGradient>
          <linearGradient id={id('brassH')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#8a6414" />
            <stop offset="0.3" stopColor="#f1d070" />
            <stop offset="0.5" stopColor="#fff2b4" />
            <stop offset="0.72" stopColor="#c99a2c" />
            <stop offset="1" stopColor="#7a5710" />
          </linearGradient>
          <linearGradient id={id('gleam')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.8" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          {/* ---- volúmenes de la madera (luces y sombras sobre la veta) ---- */}
          <linearGradient id={id('cove')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#000" stopOpacity="0.55" />
            <stop offset="0.5" stopColor="#000" stopOpacity="0.05" />
            <stop offset="1" stopColor="#ffd9a0" stopOpacity="0.3" />
          </linearGradient>
          <linearGradient id={id('cap')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffe3b8" stopOpacity="0.55" />
            <stop offset="0.35" stopColor="#ffe3b8" stopOpacity="0.12" />
            <stop offset="1" stopColor="#000" stopOpacity="0.45" />
          </linearGradient>
          <linearGradient id={id('dentil')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffdca8" stopOpacity="0.38" />
            <stop offset="0.5" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id={id('round')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#000" stopOpacity="0.5" />
            <stop offset="0.18" stopColor="#ffd9a0" stopOpacity="0.14" />
            <stop offset="0.5" stopColor="#000" stopOpacity="0.08" />
            <stop offset="1" stopColor="#000" stopOpacity="0.55" />
          </linearGradient>
          <linearGradient id={id('plinth')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffdca8" stopOpacity="0.42" />
            <stop offset="0.16" stopColor="#000" stopOpacity="0.1" />
            <stop offset="0.7" stopColor="#000" stopOpacity="0.28" />
            <stop offset="1" stopColor="#000" stopOpacity="0.62" />
          </linearGradient>
          <linearGradient id={id('bevel')} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f3c58f" stopOpacity="0.8" />
            <stop offset="0.5" stopColor="#6a4524" stopOpacity="0.15" />
            <stop offset="1" stopColor="#000" stopOpacity="0.7" />
          </linearGradient>
          <linearGradient id={id('recess')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#000" stopOpacity="0.7" />
            <stop offset="0.35" stopColor="#000" stopOpacity="0.25" />
            <stop offset="1" stopColor="#ffd9a0" stopOpacity="0.16" />
          </linearGradient>
          {/* ---- interior ---- */}
          <linearGradient id={id('wall')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={wallTop} />
            <stop offset="1" stopColor={wallBottom} />
          </linearGradient>
          <radialGradient id={id('vig')} cx="0.5" cy="0.46" r="0.78">
            <stop offset="0.5" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.62" />
          </radialGradient>
          <linearGradient id={id('topShade')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#000" stopOpacity="0.7" />
            <stop offset="1" stopColor="#000" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={id('sideL')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#000" stopOpacity="0.6" />
            <stop offset="1" stopColor="#000" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={id('sideR')} x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="#000" stopOpacity="0.6" />
            <stop offset="1" stopColor="#000" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={id('ledGlow')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={lightDef.glow} stopOpacity="0.5" />
            <stop offset="1" stopColor={lightDef.glow} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={id('led')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor={lightDef.led} stopOpacity="0.1" />
            <stop offset="0.5" stopColor={lightDef.led} stopOpacity="0.95" />
            <stop offset="1" stopColor={lightDef.led} stopOpacity="0.1" />
          </linearGradient>
          <radialGradient id={id('haze')} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor={lightDef.haze} stopOpacity="0.34" />
            <stop offset="1" stopColor={lightDef.haze} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={id('beam')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={lightDef.beam} stopOpacity="0.3" />
            <stop offset="1" stopColor={lightDef.beam} stopOpacity="0" />
          </linearGradient>
          <radialGradient id={id('pool')} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor={lightDef.beam} stopOpacity="0.6" />
            <stop offset="1" stopColor={lightDef.beam} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={id('ambient')} cx="0.5" cy="1" r="0.8">
            <stop offset="0" stopColor={glow} stopOpacity="0.32" />
            <stop offset="1" stopColor={glow} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={id('board')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e6fbf7" stopOpacity="0.78" />
            <stop offset="0.3" stopColor="#8fd0c4" stopOpacity="0.42" />
            <stop offset="1" stopColor="#3f8f86" stopOpacity="0.3" />
          </linearGradient>
          <linearGradient id={id('boardShadow')} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#000" stopOpacity="0.45" />
            <stop offset="1" stopColor="#000" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={id('sheen')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.1" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <radialGradient id={id('glare')} cx="0" cy="0" r="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <clipPath id={id('glass')}>
            <rect x={glassX} y={glassY} width={GLASS_W} height={glassH} />
          </clipPath>
          <clipPath id={id('crest')}>
            <circle cx={W / 2} cy="31" r="21.4" />
          </clipPath>
          <clipPath id={id('cameo')}>
            <circle cx={cameo.x} cy={cameo.y} r="11" />
          </clipPath>
          <clipPath id={id('plateClip')}>
            <rect x={plateX} y={plateY} width={plateW} height={plateH} rx="3" />
          </clipPath>
          {Array.from({ length: rows }).map((_, r) => (
            <g key={r}>
              <linearGradient id={id(`rf${r}`)} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={boardY(r) + 1} y2={boardY(r) + 30}>
                <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
                <stop offset="1" stopColor="#fff" stopOpacity="0" />
              </linearGradient>
              <mask id={id(`rm${r}`)} maskUnits="userSpaceOnUse" x={glassX} y={boardY(r)} width={GLASS_W} height="32">
                <rect x={glassX} y={boardY(r)} width={GLASS_W} height="32" fill={`url(#${id(`rf${r}`)})`} />
              </mask>
            </g>
          ))}

          {/* ---- copa: la imagen original sin los textos ni el escudo de la UEFA, más lo nuevo ---- */}
          <radialGradient id={id('halo')} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
            <stop offset="0.6" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={id('aura')} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0.5" stopColor="#ffd96a" stopOpacity="0.5" />
            <stop offset="1" stopColor="#ffd96a" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={id('glint')} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.8" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <clipPath id={id('sph')}>
            <circle cx="125" cy="110" r="106" />
          </clipPath>
          <symbol id={id('cup')} viewBox={`0 0 ${CUP_W} ${CUP_H}`} width={CUP_W} height={CUP_H} overflow="visible">
            <image href="/copa.png" x="0" y="0" width={CUP_W} height={CUP_H} />
            {/* Valprimos en arco entre dos filetes, como el UEFA original */}
            <path d={arcPath(MID, ARC_CY, ARC_R + 10 + 4.5, ARC_HALF)} fill="none" stroke="#101012" strokeWidth="1.7" />
            <path d={arcPath(MID, ARC_CY, ARC_R - 4.5, ARC_HALF)} fill="none" stroke="#101012" strokeWidth="1.7" />
            <ArcRun text="VALPRIMOS" cx={MID} cy={ARC_CY} R={ARC_R} size={ARC_SIZE} tracking={ARC_TRACK} />
            <Run text="QUINIELA" cx={MID} baseline={327} size={MAIN_SIZE} tracking={MAIN_TRACK} />
            <circle cx="125" cy="404" r="50" fill={`url(#${id('halo')})`} />
          </symbol>
          {/* cada copa (con su logo y su temporada) se define una vez y se usa dos veces: la copa y su reflejo */}
          {trophies.map((t, idx) => (
            <g key={`${t.competition}-${t.season}`} id={id(`t${idx}`)}>
              <use href={`#${id('cup')}`} xlinkHref={`#${id('cup')}`} width={CUP_W} height={CUP_H} />
              <image href={CUP_LOGO[t.competition] ?? competitionDef(t.competition).logo} x="93" y="372" width="64" height="64" preserveAspectRatio="xMidYMid meet" />
              <Run text={seasonLabel(t.season)} cx={MID} baseline={346} size={SEASON_SIZE} tracking={0.08} />
            </g>
          ))}
        </defs>

        {/* ================= MUEBLE ================= */}
        {/* sombra de contacto del mueble */}
        <rect x="0" y="0" width={W} height={H} rx="9" fill={url('woodH')} />
        {/* pilares con la veta en vertical */}
        <rect x="0" y={TOP} width={FRAME} height={glassH + BASE} fill={url('woodV')} />
        <rect x={W - FRAME} y={TOP} width={FRAME} height={glassH + BASE} fill={url('woodV')} />
        <rect x="0" y={TOP} width={FRAME} height={glassH} fill={url('round')} />
        <rect x={W - FRAME} y={TOP} width={FRAME} height={glassH} fill={url('round')} />

        {/* cornisa: filete, gola (cóncava), dentículos y moldura */}
        <rect x="0" y="0" width={W} height="7" rx="3" fill={url('cap')} />
        <rect x="0" y="7" width={W} height="20" fill={url('cove')} />
        {dentils.map((x) => (
          <g key={x}>
            <rect x={x} y="29" width="8.6" height="10" fill={url('woodH')} />
            <rect x={x} y="29" width="8.6" height="10" fill={url('dentil')} />
            <rect x={x} y="39" width="8.6" height="2" fill="#000" opacity="0.42" />
          </g>
        ))}
        <rect x="0" y="27" width={W} height="2" fill="#000" opacity="0.35" />
        <rect x="0" y="41.5" width={W} height="4" fill={url('cap')} />
        <rect x="0" y="45.5" width={W} height={TOP - 45.5} fill="#000" opacity="0.18" />
        <path d={`M24,${TOP - 8} H${W / 2 - 42}`} stroke={url('brassH')} strokeWidth="1.6" strokeLinecap="round" opacity="0.9" />
        <path d={`M${W - 24},${TOP - 8} H${W / 2 + 42}`} stroke={url('brassH')} strokeWidth="1.6" strokeLinecap="round" opacity="0.9" />
        {[-1, 1].map((sd) => (
          <g key={sd} fill={url('brassH')}>
            <path d={`M${W / 2 + sd * 50},${TOP - 12} l${sd * 4},4 l${-sd * 4},4 l${-sd * 4},-4 Z`} />
            <circle cx={W / 2 + sd * 62} cy={TOP - 8} r="1.7" />
          </g>
        ))}
        {/* escudo de Valprimos, encajado en la cornisa */}
        <ellipse cx={W / 2} cy="60" rx="25" ry="4" fill="#000" opacity="0.4" />
        <circle cx={W / 2} cy="31" r="29" fill={url('woodH')} />
        <circle cx={W / 2} cy="31" r="29" fill="#000" opacity="0.28" />
        <circle cx={W / 2} cy="31" r="28.5" fill="none" stroke="#000" strokeOpacity="0.6" strokeWidth="1.5" />
        <circle cx={W / 2} cy="31" r="25" fill="#1b0f07" stroke={url('brassH')} strokeWidth="3.4" />
        <circle cx={W / 2} cy="31" r="21.4" fill="none" stroke="#f6dc8a" strokeOpacity="0.45" strokeWidth="0.7" />
        {st.crest === 'foto' ? (
          <g>
            <circle cx={W / 2} cy="31" r="21.4" fill={hsl(nameHue, 38, 26)} />
            <Run text={plain(initialsOf(name))} cx={W / 2} baseline={31 + 7} size={20} tracking={0.05} fill={hsl(nameHue, 75, 82)} />
            {avatar ? (
              <image href={`/api/avatar/${playerId}?v=${avatar}`} x={W / 2 - 21.4} y={31 - 21.4} width="42.8" height="42.8" preserveAspectRatio="xMidYMid slice" clipPath={url('crest')} />
            ) : null}
          </g>
        ) : (
          <image href="/valprimos.png" x={W / 2 - 20} y={31 - 19} width="40" height="38" preserveAspectRatio="xMidYMid meet" />
        )}
        <path d={`M${W / 2 - 21},25 A22,22 0 0 1 ${W / 2 - 4},10.5`} fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="2" strokeLinecap="round" />

        {/* zócalo: moldura, panel rehundido y placa atornillada */}
        <rect x="0" y={H - BASE} width={W} height={BASE} fill={url('plinth')} />
        <rect x="0" y={H - BASE} width={W} height="2" fill="#ffd9a0" opacity="0.4" />
        <rect x="0" y={H - BASE + 2} width={W} height="1.6" fill="#000" opacity="0.5" />
        <rect x="0" y={H - 10} width={W} height="10" fill="#000" opacity="0.4" />
        <path d={`M20,${H - BASE + 10} H${W - 20}`} stroke={url('brassH')} strokeWidth="1.3" opacity="0.75" />
        <rect x="26" y={H - BASE + 14} width={W - 52} height={BASE - 28} rx="3" fill={url('woodH')} />
        <rect x="26" y={H - BASE + 14} width={W - 52} height={BASE - 28} rx="3" fill={url('recess')} />
        <rect x="26" y={H - BASE + 14} width={W - 52} height={BASE - 28} rx="3" fill="none" stroke="#000" strokeOpacity="0.55" strokeWidth="1.2" />
        <rect x={plateX} y={plateY + 1.8} width={plateW} height={plateH} rx="3" fill="#000" opacity="0.5" />
        <rect x={plateX} y={plateY} width={plateW} height={plateH} rx="3" fill={url('brass')} stroke="#5f400a" strokeWidth="0.9" />
        <rect x={plateX} y={plateY} width={plateW} height={plateH} rx="3" fill={url('brushed')} opacity="0.55" />
        <rect x={plateX + 2.2} y={plateY + 2.2} width={plateW - 4.4} height={plateH - 4.4} rx="1.8" fill="none" stroke="#fff6c8" strokeOpacity="0.55" strokeWidth="0.6" />
        {[
          [plateX + 5.5, plateY + 5.5],
          [plateX + plateW - 5.5, plateY + 5.5],
          [plateX + 5.5, plateY + plateH - 5.5],
          [plateX + plateW - 5.5, plateY + plateH - 5.5],
        ].map(([sx, sy], i) => (
          <g key={i}>
            <circle cx={sx} cy={sy} r="1.9" fill="#d3a43c" stroke="#5f400a" strokeWidth="0.5" />
            <path d={`M${sx - 1.2},${sy - 0.4} L${sx + 1.2},${sy + 0.4}`} stroke="#4a3208" strokeWidth="0.55" />
          </g>
        ))}
        <circle cx={cameo.x} cy={cameo.y + 1.5} r="14.5" fill="#000" opacity="0.35" />
        <circle cx={cameo.x} cy={cameo.y} r="14.5" fill="#24150b" stroke={url('brassH')} strokeWidth="2.4" />
        <circle cx={cameo.x} cy={cameo.y} r="11" fill={hsl(nameHue, 38, 26)} />
        <Run text={plain(initialsOf(name))} cx={cameo.x} baseline={cameo.y + 3.5} size={10} tracking={0.05} fill={hsl(nameHue, 75, 82)} />
        {avatar ? (
          <image href={`/api/avatar/${playerId}?v=${avatar}`} x={cameo.x - 11} y={cameo.y - 11} width="22" height="22" preserveAspectRatio="xMidYMid slice" clipPath={url('cameo')} />
        ) : null}
        <Run text={plateText} cx={(cameo.x + 14.5 + 246) / 2} baseline={plateY + plateH / 2 + plateSize * 0.35} size={plateSize} tracking={0.12} fill="#3a2705" />
        <path d={`M248,${plateY + 5} V${plateY + plateH - 5}`} stroke="#6b4608" strokeOpacity="0.6" strokeWidth="1" />
        <Run text={countText} cx={287} baseline={plateY + plateH / 2 + 3} size={8.2} tracking={0.12} fill="#3a2705" />
        <g clipPath={url('plateClip')} aria-hidden="true">
          <polygon className="vt-gleam" points={`${plateX - 16},${plateY + plateH} ${plateX - 2},${plateY + plateH} ${plateX + 12},${plateY} ${plateX - 2},${plateY}`} fill={url('gleam')} />
        </g>

        {/* ================= INTERIOR ================= */}
        <g clipPath={url('glass')}>
          <rect x={glassX} y={glassY} width={GLASS_W} height={glassH} fill={url('wall')} />
          <rect x={glassX} y={glassY} width={GLASS_W} height={glassH} fill={url('velvet')} opacity="0.2" />
          <rect x={glassX} y={glassY} width={GLASS_W} height={glassH} fill={url('vig')} />

          {Array.from({ length: rows }).map((_, r) => {
            const rowTop = TOP + r * ROW;
            const by = boardY(r);
            return (
              <g key={r}>
                {/* luz ambiente del color del jugador, sobre la balda */}
                <rect x={glassX} y={by - 74} width={GLASS_W} height={82} fill={url('ambient')} />
                {/* tira de LED bajo la cornisa / la balda de arriba */}
                <g className={empty ? 'vt-led vt-led-dead' : 'vt-led'}>
                  <rect x={glassX} y={rowTop + 2} width={GLASS_W} height="46" fill={url('ledGlow')} />
                  <rect x={glassX + 6} y={rowTop + 1.2} width={GLASS_W - 12} height="2.4" rx="1.2" fill={url('led')} />
                </g>
                {Array.from({ length: inRow(r) }).map((__, j) => {
                  const cx = slotX(r, j);
                  const k = r * PER_ROW + j;
                  return (
                    <g key={j} className={empty ? 'vt-beam vt-beam-dead' : 'vt-beam'} style={{ animationDelay: `${(k * 0.9) % 5}s` }}>
                      <ellipse cx={cx} cy={rowTop + ROW * 0.5} rx="66" ry={ROW * 0.52} fill={url('haze')} />
                      <polygon points={`${cx - 9},${rowTop + 4} ${cx + 9},${rowTop + 4} ${cx + 60},${by} ${cx - 60},${by}`} fill={url('beam')} />
                      <ellipse cx={cx} cy={by + 1} rx="54" ry="7" fill={url('pool')} />
                      <ellipse cx={cx} cy={rowTop + 3.4} rx="9" ry="2.8" fill={url('brassH')} />
                      <ellipse cx={cx} cy={rowTop + 4.4} rx="5" ry="1.4" fill={lightDef.led} />
                    </g>
                  );
                })}
                {/* balda de cristal: cara superior, canto frontal, sombra y pasadores de latón */}
                <rect x={glassX} y={by - 6} width={GLASS_W} height="6" fill="#fff" opacity="0.07" />
                <rect x={glassX} y={by + 9} width={GLASS_W} height="20" fill={url('boardShadow')} />
                <rect x={glassX} y={by} width={GLASS_W} height="9" fill={url('board')} />
                <path d={`M${glassX},${by + 0.5} H${glassX + GLASS_W}`} stroke="#fff" strokeOpacity="0.85" strokeWidth="0.9" />
                <path d={`M${glassX},${by + 8.6} H${glassX + GLASS_W}`} stroke="#6fd3c2" strokeOpacity="0.55" strokeWidth="0.8" />
                {[glassX + 9, glassX + GLASS_W - 9].map((px) => (
                  <g key={px}>
                    <circle cx={px} cy={by + 4.5} r="3.4" fill={url('brass')} stroke="#5f400a" strokeWidth="0.5" />
                    <circle cx={px - 0.8} cy={by + 3.6} r="1" fill="#fff" opacity="0.7" />
                  </g>
                ))}
              </g>
            );
          })}

          {/* sombras de profundidad: bajo la cornisa y junto a los pilares */}
          <rect x={glassX} y={glassY} width={GLASS_W} height="22" fill={url('topShade')} />
          <rect x={glassX} y={glassY} width="18" height={glassH} fill={url('sideL')} />
          <rect x={glassX + GLASS_W - 18} y={glassY} width="18" height={glassH} fill={url('sideR')} />

          {/* polvo flotando en la luz */}
          <g aria-hidden="true">
            {motes.map((m, i) => (
              <circle key={i} className="vt-mote" cx={m.x.toFixed(1)} cy={m.y.toFixed(1)} r={m.r.toFixed(2)} fill={empty ? '#cfc6b0' : lightDef.beam} style={{ animationDelay: `${m.d.toFixed(2)}s`, animationDuration: `${m.t.toFixed(2)}s` }} />
            ))}
          </g>

          {/* ---- copas ---- */}
          {trophies.map((t, idx) => {
            const r = Math.floor(idx / PER_ROW);
            const j = idx % PER_ROW;
            const cx = slotX(r, j);
            const x = cx - (CUP_W * S) / 2;
            const by = boardY(r);
            const y = by - cupH + 1;
            const def = competitionDef(t.competition);
            const season = seasonLabel(t.season);
            return (
              <g key={`${t.competition}-${t.season}`}>
                <ellipse cx={cx} cy={by + 1.5} rx="30" ry="4" fill="#000" opacity="0.38" />
                {/* reflejo en el cristal de la balda */}
                <g mask={`url(#${id(`rm${r}`)})`} aria-hidden="true">
                  <g opacity="0.34" transform={`translate(${x.toFixed(1)},${(by + 1 + cupH).toFixed(1)}) scale(${S},${-S})`}>
                    <use href={`#${id(`t${idx}`)}`} xlinkHref={`#${id(`t${idx}`)}`} />
                  </g>
                </g>
                <g transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`}>
                  <g className="vt-cup" style={{ ['--i' as string]: idx } as CSSProperties}>
                    <title>{`Copa Quiniela ${def.short} ${season}`}</title>
                    <g className="vt-lift">
                      <g transform={`scale(${S})`}>
                        {idx === 0 && <circle className="vt-aura" cx="125" cy="150" r="165" fill={url('aura')} />}
                        <use href={`#${id(`t${idx}`)}`} xlinkHref={`#${id(`t${idx}`)}`} />
                        {/* destello que cruza la esfera dorada cada pocos segundos */}
                        <g clipPath={url('sph')} aria-hidden="true">
                          <g transform="rotate(20 125 110)">
                            <rect className="vt-glint" x="-60" y="-40" width="42" height="340" fill={url('glint')} style={{ animationDelay: `${(idx * 1.7) % 6}s` }} />
                          </g>
                        </g>
                        {/* la posición va en el grupo y la animación en el trazo: si no, la animación pisaría la posición */}
                        <g transform="translate(184,52) scale(1.5)" aria-hidden="true">
                          <path className="vt-spark" style={{ animationDelay: `${(idx * 1.3) % 4}s` }} d={SPARK} fill="#fff" />
                        </g>
                        <g transform="translate(58,170) scale(1.2)" aria-hidden="true">
                          <path className="vt-spark" style={{ animationDelay: `${(idx * 1.3 + 2) % 4}s` }} d={SPARK} fill="#fff" />
                        </g>
                      </g>
                    </g>
                  </g>
                </g>
              </g>
            );
          })}

          {/* ---- telarañas y araña: solo si no hay ninguna copa ---- */}
          {empty && (
            <g>
              <Web R={150} seed={7} dur={7} transform={`translate(${glassX},${glassY})`} clip={id('glass')} />
              <Web R={112} seed={19} dur={9} transform={`translate(${glassX + GLASS_W},${glassY}) scale(-1,1)`} clip={id('glass')} />
              <Web R={92} seed={31} dur={8} transform={`translate(${glassX},${glassY + glassH}) scale(1,-1)`} clip={id('glass')} />
              <Web R={64} seed={43} dur={10} transform={`translate(${glassX + GLASS_W},${glassY + glassH}) scale(-1,-1)`} clip={id('glass')} />
              <Spider x={glassX + GLASS_W - 84} y0={glassY} drop={70} />
            </g>
          )}

          {/* ---- cristal: reflejos suaves, destellos y un brillo que lo cruza de vez en cuando ---- */}
          <g aria-hidden="true">
            <polygon points={`${glassX + 30},${glassY} ${glassX + 130},${glassY} ${glassX + 40},${glassY + glassH} ${glassX - 60},${glassY + glassH}`} fill={url('sheen')} />
            <polygon points={`${glassX + 190},${glassY} ${glassX + 224},${glassY} ${glassX + 134},${glassY + glassH} ${glassX + 100},${glassY + glassH}`} fill="#fff" opacity="0.045" />
            <polygon points={`${glassX + 52},${glassY} ${glassX + 60},${glassY} ${glassX - 22},${glassY + glassH} ${glassX - 30},${glassY + glassH}`} fill="#fff" opacity="0.12" />
            <circle cx={glassX} cy={glassY} r="170" fill={url('glare')} />
            <g className="vt-sweep">
              <polygon points={`${glassX - 90},${glassY} ${glassX - 56},${glassY} ${glassX - 156},${glassY + glassH} ${glassX - 190},${glassY + glassH}`} fill="#fff" opacity="0.11" />
            </g>
          </g>
        </g>

        {/* remate de latón alrededor del cristal y marco de la puerta */}
        <rect x={glassX - 4} y={glassY - 4} width={GLASS_W + 8} height={glassH + 8} fill="none" stroke="#000" strokeOpacity="0.55" strokeWidth="1.6" />
        <rect x={glassX - 1.6} y={glassY - 1.6} width={GLASS_W + 3.2} height={glassH + 3.2} fill="none" stroke={url('brassH')} strokeWidth="3.2" />
        <rect x={glassX} y={glassY} width={GLASS_W} height={glassH} fill="none" stroke="#fff" strokeOpacity="0.14" strokeWidth="0.8" />

        {/* herrajes: bisagras a la izquierda, cerradura a la derecha */}
        {[0.2, 0.8].map((f) => {
          const hy = glassY + glassH * f;
          return (
            <g key={f}>
              <rect x="3.2" y={hy - 13} width={FRAME - 6.4} height="26" rx="1.6" fill="#000" opacity="0.4" transform="translate(0.8,1.2)" />
              <rect x="3.2" y={hy - 13} width={FRAME - 6.4} height="26" rx="1.6" fill={url('brassH')} stroke="#5f400a" strokeWidth="0.7" />
              <path d={`M${FRAME / 2},${hy - 13} V${hy + 13}`} stroke="#5f400a" strokeWidth="1" />
              {[-8.5, 8.5].map((o) => (
                <circle key={o} cx={FRAME / 2} cy={hy + o} r="1.3" fill="#7a5a14" />
              ))}
            </g>
          );
        })}
        <g>
          <rect x={W - FRAME + 3.2} y={midY - 15} width={FRAME - 6.4} height="30" rx="2" fill="#000" opacity="0.4" transform="translate(0.8,1.2)" />
          <rect x={W - FRAME + 3.2} y={midY - 15} width={FRAME - 6.4} height="30" rx="2" fill={url('brassH')} stroke="#5f400a" strokeWidth="0.7" />
          <circle cx={W - FRAME / 2} cy={midY - 4} r="2.5" fill="#150e06" />
          <rect x={W - FRAME / 2 - 0.9} y={midY - 3} width="1.8" height="6" rx="0.8" fill="#150e06" />
          <circle cx={W - FRAME / 2} cy={midY + 11} r="1.2" fill="#7a5a14" />
          <circle cx={W - FRAME / 2} cy={midY - 12} r="1.2" fill="#7a5a14" />
        </g>

        {/* canto biselado de todo el mueble */}
        <rect x="0.8" y="0.8" width={W - 1.6} height={H - 1.6} rx="8.4" fill="none" stroke={url('bevel')} strokeWidth="1.6" />
      </svg>
      </div>
      {empty && <p className="vt-note">Ni una copa todavía. Las telarañas no mienten.</p>}
    </div>
  );
}

const CSS = `
.vt-wrap { margin: 16px 0 6px; }
.vt-frame { border-radius: 10px; box-shadow: 0 10px 22px rgba(0,0,0,.45); }
.vt-svg { display: block; width: 100%; height: auto; border-radius: 10px; }
.vt-note { margin: 10px 0 0; text-align: center; font-size: 13px; color: var(--muted); }
.vt-web-ray { fill: none; stroke: #eef2f4; stroke-opacity: .5; stroke-width: .8; }
.vt-web-ring { fill: none; stroke: #eef2f4; stroke-opacity: .42; stroke-width: .7; }
.vt-thread { stroke: #eef2f4; stroke-opacity: .55; stroke-width: .7; }
.vt-legs { fill: none; stroke: #15110e; stroke-width: 1; stroke-linecap: round; }

/* --- animaciones --- */
.vt-flutter { animation: vt-flutter 8s ease-in-out infinite alternate; }
.vt-spider-drop { animation: vt-drop-spider 14s ease-in-out infinite; }
.vt-spider { transform-box: fill-box; transform-origin: 50% 0%; animation: vt-swing 5s ease-in-out infinite; }
.vt-beam { animation: vt-beam 6s ease-in-out infinite alternate; }
.vt-beam-dead, .vt-led-dead { animation: vt-flicker 9s linear infinite; }
.vt-led { animation: vt-beam 7s ease-in-out infinite alternate; }
.vt-mote { opacity: 0; animation: vt-float 8s ease-in infinite; }
.vt-cup { animation: vt-in .9s cubic-bezier(.2,.9,.3,1.15) backwards; animation-delay: calc(var(--i, 0) * .18s + .1s); }
.vt-lift { transition: transform .25s ease, filter .25s ease; }
.vt-cup:hover .vt-lift { transform: translateY(-4px); filter: brightness(1.08); }
.vt-aura { animation: vt-aura 3.6s ease-in-out infinite alternate; }
.vt-glint { animation: vt-glint 7s ease-in-out infinite; }
.vt-spark { transform-box: fill-box; transform-origin: 50% 50%; animation: vt-twinkle 4s ease-in-out infinite; opacity: 0; }
.vt-sweep { animation: vt-sweep 12s ease-in-out infinite; }
.vt-gleam { animation: vt-gleam 9s ease-in-out infinite; }

@keyframes vt-in { from { opacity: 0; transform: translateY(-34px); } to { opacity: 1; transform: none; } }
@keyframes vt-beam { from { opacity: .78; } to { opacity: 1; } }
@keyframes vt-flicker { 0%, 100% { opacity: .1; } 5% { opacity: 0; } 7% { opacity: .22; } 9% { opacity: .02; } 11% { opacity: .12; } 47% { opacity: .1; } 48% { opacity: .0; } 49% { opacity: .26; } 51% { opacity: .04; } 53% { opacity: .1; } 83% { opacity: .1; } 84% { opacity: .02; } 86% { opacity: .18; } }
@keyframes vt-float { 0% { opacity: 0; transform: translate(0, 0); } 18% { opacity: .75; } 100% { opacity: 0; transform: translate(7px, -52px); } }
@keyframes vt-aura { from { opacity: .35; } to { opacity: .8; } }
@keyframes vt-glint { 0% { transform: translateX(0); } 20%, 100% { transform: translateX(340px); } }
@keyframes vt-twinkle { 0%, 70%, 100% { opacity: 0; transform: scale(.3); } 80% { opacity: 1; transform: scale(1); } 90% { opacity: .2; transform: scale(.6); } }
@keyframes vt-sweep { 0%, 100% { transform: translateX(0); } 24% { transform: translateX(560px); } 24.1% { transform: translateX(0); } }
@keyframes vt-gleam { 0%, 62%, 100% { transform: translateX(0); } 82% { transform: translateX(380px); } }
@keyframes vt-flutter { from { transform: scale(1) skewX(0deg); } to { transform: scale(1.014) skewX(.9deg); } }
@keyframes vt-swing { 0%, 100% { transform: rotate(-3deg); } 50% { transform: rotate(3deg); } }
@keyframes vt-drop-spider { 0%, 12% { transform: translateY(0); } 42%, 58% { transform: translateY(46px); } 88%, 100% { transform: translateY(0); } }
.vt-zoomed *, .vt-zoomed { animation: none !important; transition: none !important; }
.vt-zoomed .vt-mote, .vt-zoomed .vt-glint, .vt-zoomed .vt-sweep, .vt-zoomed .vt-gleam { display: none; }
.vt-zoomed .vt-spark { opacity: .8; transform: none; }
.vt-zoomed .vt-beam-dead, .vt-zoomed .vt-led-dead { opacity: .1; }
@media (prefers-reduced-motion: reduce) {
  .vt-flutter, .vt-spider-drop, .vt-spider, .vt-beam, .vt-beam-dead, .vt-led, .vt-led-dead, .vt-mote, .vt-cup, .vt-aura, .vt-glint, .vt-sweep, .vt-gleam { animation: none; }
  .vt-beam-dead, .vt-led-dead { opacity: .1; }
  .vt-mote, .vt-glint, .vt-sweep, .vt-gleam { display: none; }
  .vt-spark { animation: none; opacity: .8; transform: none; }
  .vt-cup:hover .vt-lift { transform: none; }
}
`;
