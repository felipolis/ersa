// What each piece does, in words a newcomer understands. Shown on the cards.
import type { NodeId } from './nodes.ts';

export const roles: Record<NodeId, string> = {
  yourscreen: 'Mostra a conversa para você',
  yourvault: 'Guarda as chaves, tranca e abre',
  theirscreen: 'Mostra a conversa à outra pessoa',
  theirvault: 'Guarda as chaves do outro lado',
  site: 'Entrega o app, igual para todos',
  gateway: 'Porta de entrada da rede',
  rooms: 'Abre e fecha salas, freia robôs',
  relay: 'Leva envelopes que não sabe abrir',
  calls: 'Empresta passagem para voz e vídeo',
  roomstate: 'Lembra as salas por pouco tempo',
  mailbox: 'Guarda o envelope até a entrega',
  turn: 'Repassa a chamada e esconde o IP',
  keys: 'Guarda os segredos do servidor',
  metrics: 'Conta totais, nunca pessoas',
  channel: 'Leva o convite à outra pessoa',
  watcher: 'Percebe se o site foi trocado',
  attacker: 'Tenta ler, roubar ou trocar algo',
};
