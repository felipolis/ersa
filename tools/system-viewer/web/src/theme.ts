// One palette per theme, shared by the SVG map, the WebGL packets and the
// panels. Words for newcomers live here too, so every screen names things alike.
import type { Column, Lang, NodeKind, StepKind } from '../../model/schema.ts';

export type ThemeName = 'dark' | 'light';

interface Palette {
  /** Colour of each kind of packet. */
  step: Record<StepKind, string>;
  /** Accent of each kind of piece. */
  kind: Record<NodeKind, string>;
  lang: Record<Lang, string>;
  /** Page colour behind the packets, for the outline of their labels (WebGL cannot read CSS). */
  canvas: { surface: string };
  /** Packets glow on dark and sit on paper in light. */
  glow: boolean;
}

const PALETTES: Record<ThemeName, Palette> = {
  dark: {
    step: {
      request: '#38bdf8',
      response: '#4ade80',
      sealed: '#b794ff',
      crypto: '#fbbf24',
      write: '#2dd4bf',
      read: '#94a3b8',
      erase: '#fb923c',
      attack: '#fb5a72',
    },
    kind: {
      client: '#7dd3fc',
      vault: '#fbbf24',
      edge: '#38bdf8',
      service: '#b794ff',
      cache: '#2dd4bf',
      infra: '#94a3b8',
      external: '#cbd5e1',
      threat: '#fb5a72',
    },
    lang: { ts: '#5b9bff', rust: '#ff8a3d' },
    canvas: { surface: '#0d121c' },
    glow: true,
  },
  light: {
    step: {
      request: '#0284c7',
      response: '#16a34a',
      sealed: '#7c3aed',
      crypto: '#b45309',
      write: '#0d9488',
      read: '#64748b',
      erase: '#ea580c',
      attack: '#e11d48',
    },
    kind: {
      client: '#0284c7',
      vault: '#b45309',
      edge: '#0369a1',
      service: '#7c3aed',
      cache: '#0d9488',
      infra: '#64748b',
      external: '#475569',
      threat: '#e11d48',
    },
    lang: { ts: '#2563eb', rust: '#ea580c' },
    canvas: { surface: '#f7f8fb' },
    glow: false,
  },
};

export function paletteOf(theme: ThemeName): Palette {
  return PALETTES[theme];
}

export const LANG_NAMES: Record<Lang, string> = {
  ts: 'TypeScript',
  rust: 'Rust',
};

export const KIND_NAMES: Record<NodeKind, string> = {
  client: 'tela',
  vault: 'cofre de chaves',
  edge: 'porta de entrada',
  service: 'serviço do Ersa',
  cache: 'memória, sem disco',
  infra: 'peça de apoio',
  external: 'fora do Ersa',
  threat: 'ameaça',
};

/** What a packet of each kind means, in plain words. */
export const STEP_NAMES: Record<StepKind, string> = {
  request: 'pedido',
  response: 'resposta',
  sealed: 'trancado',
  crypto: 'no aparelho',
  write: 'guarda',
  read: 'lê',
  erase: 'apaga',
  attack: 'ataque',
};

export const STEP_HINTS: Record<StepKind, string> = {
  request: 'uma peça pede algo a outra e espera a resposta',
  response: 'a resposta volta para quem pediu',
  sealed: 'conteúdo cifrado passando; ninguém no caminho consegue ler',
  crypto: 'trabalho com chaves, sem sair do aparelho',
  write: 'algo fica na memória, com prazo para sumir',
  read: 'algo guardado é lido',
  erase: 'algo é destruído de verdade, sem cópia',
  attack: 'alguém tenta ler, roubar ou falsificar',
};

/** The lanes, left to right: you → the blind server → the other person. */
export const LANES: Record<Column, { title: string; hint: string }> = {
  you: { title: 'Você', hint: 'as chaves só existem nas pontas' },
  edge: { title: 'Porta de entrada', hint: 'entrega o app e recebe conexões' },
  services: { title: 'Serviços do Ersa', hint: 'carregam, sem conseguir ler' },
  data: { title: 'Memória', hint: 'tudo com prazo, nada em disco' },
  support: { title: 'Apoio', hint: 'peças prontas' },
  outside: { title: 'Fora do Ersa', hint: 'o que não controlamos' },
  them: { title: 'A outra pessoa', hint: 'as chaves só existem nas pontas' },
};

export function accentOf(node: { kind: NodeKind; lang?: Lang }, theme: ThemeName): string {
  const palette = PALETTES[theme];
  return node.lang && node.kind === 'client' ? palette.lang[node.lang] : palette.kind[node.kind];
}

export function hexToNumber(hex: string): number {
  return Number.parseInt(hex.slice(1), 16);
}
