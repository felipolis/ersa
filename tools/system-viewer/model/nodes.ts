// Every piece of Ersa. You on the left, the other person on the right, and between them a
// server that only carries what it cannot read.
import type { Flow, NodeGroup, SystemNode } from './schema.ts';

export const groups = [
  { id: 'yourdevice', label: 'Seu aparelho', column: 'you' },
  { id: 'door', label: 'Portaria', column: 'edge' },
  { id: 'core', label: 'Serviços · 3 no total', column: 'services' },
  { id: 'memory', label: 'Memória · nada em disco', column: 'data' },
  { id: 'platform', label: 'Peças de apoio', column: 'support' },
  { id: 'world', label: 'Fora do Ersa', column: 'outside' },
  { id: 'theirdevice', label: 'Aparelho da outra pessoa', column: 'them' },
] as const satisfies readonly NodeGroup[];

export const nodes = [
  // ── devices ──
  {
    id: 'yourscreen',
    label: 'Sua tela',
    tech: 'React + Vite',
    kind: 'client',
    lang: 'ts',
    group: 'yourdevice',
    lines: ['só desenha a conversa', 'nunca recebe uma chave'],
  },
  {
    id: 'yourvault',
    label: 'Seu cofre',
    tech: 'Rust → WebAssembly',
    kind: 'vault',
    lang: 'rust',
    group: 'yourdevice',
    lines: ['OpenMLS, com cifras pós-quânticas', 'roda isolado, num Web Worker'],
  },
  {
    id: 'theirscreen',
    label: 'Tela dela',
    tech: 'React + Vite',
    kind: 'client',
    lang: 'ts',
    group: 'theirdevice',
    lines: ['só desenha a conversa', 'nunca recebe uma chave'],
  },
  {
    id: 'theirvault',
    label: 'Cofre dela',
    tech: 'Rust → WebAssembly',
    kind: 'vault',
    lang: 'rust',
    group: 'theirdevice',
    lines: ['OpenMLS, com cifras pós-quânticas', 'roda isolado, num Web Worker'],
  },

  // ── the door ──
  {
    id: 'site',
    label: 'Site',
    tech: 'Caddy · arquivos prontos',
    kind: 'edge',
    group: 'door',
    lines: ['mesmos arquivos para todo mundo', 'só roda código do próprio site'],
  },
  {
    id: 'gateway',
    label: 'Gateway',
    tech: 'Envoy · TLS 1.3 híbrido',
    kind: 'edge',
    group: 'door',
    lines: ['TLS com X25519 + ML-KEM-768', 'não anota IP nem endereço'],
  },

  // ── services ──
  {
    id: 'rooms',
    label: 'Salas',
    tech: 'Rust · axum',
    kind: 'service',
    lang: 'rust',
    group: 'core',
    lines: ['cria, abre a porta e destrói salas', 'única que assina passes'],
  },
  {
    id: 'relay',
    label: 'Mensageiro',
    tech: 'Rust · WebSocket',
    kind: 'service',
    lang: 'rust',
    group: 'core',
    lines: ['leva mensagens e arquivos trancados', 'não tem chave nenhuma de conteúdo'],
  },
  {
    id: 'calls',
    label: 'Chamadas',
    tech: 'Rust · axum',
    kind: 'service',
    lang: 'rust',
    group: 'core',
    lines: ['dá senha temporária para ligar', 'não vê nem ouve a chamada'],
  },

  // ── data ──
  {
    id: 'roomstate',
    label: 'Salas abertas',
    tech: 'Redis, sem disco',
    kind: 'cache',
    group: 'memory',
    lines: ['2 lugares por sala, prazo de validade', 'metade da chave de cada aparelho'],
  },
  {
    id: 'mailbox',
    label: 'Fila de entrega',
    tech: 'Redis, sem disco',
    kind: 'cache',
    group: 'memory',
    lines: ['guarda por minutos se a rede cair', 'apaga assim que é entregue'],
  },

  // ── support ──
  {
    id: 'turn',
    label: 'Repassador',
    tech: 'coturn',
    kind: 'infra',
    group: 'platform',
    lines: ['um não descobre o IP do outro', 'repassa voz e vídeo trancados'],
  },
  {
    id: 'keys',
    label: 'Cofre do servidor',
    tech: 'OpenBao',
    kind: 'infra',
    group: 'platform',
    lines: ['chave que assina os passes', 'nunca chaves de conversa'],
  },
  {
    id: 'metrics',
    label: 'Medidores',
    tech: 'OpenTelemetry · Grafana',
    kind: 'infra',
    group: 'platform',
    lines: ['só totais: salas criadas, conexões', 'sem sala, sem IP, sem pessoa'],
  },

  // ── outside ──
  {
    id: 'channel',
    label: 'Outro app',
    tech: 'WhatsApp, ligação',
    kind: 'external',
    group: 'world',
    lines: ['por onde vão o link e o código', 'escolha de quem convida'],
  },
  {
    id: 'watcher',
    label: 'Vigia do site',
    tech: 'TypeScript',
    kind: 'external',
    lang: 'ts',
    group: 'world',
    lines: ['baixa o site como um visitante', 'compara arquivo por arquivo'],
  },
  {
    id: 'attacker',
    label: 'Espião',
    tech: 'quem quer ler',
    kind: 'threat',
    group: 'world',
    lines: ['grava a rede, rouba links', 'invade servidores'],
  },
] as const satisfies readonly SystemNode[];

export type NodeId = (typeof nodes)[number]['id'];

/** Types a flow against the real node ids, so a typo or a removed piece fails the build. */
export function defineFlow(flow: Flow<NodeId>): Flow<NodeId> {
  return flow;
}
