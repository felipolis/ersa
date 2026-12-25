// What each piece does, in words a newcomer understands. Shown on the cards.
import type { NodeId } from './nodes.ts';

export const roles: Record<NodeId, string> = {
  yourscreen: 'Mostra a conversa para você',
  yourvault: 'Guarda as suas chaves, tranca e abre tudo',
  theirscreen: 'Mostra a conversa para a outra pessoa',
  theirvault: 'Guarda as chaves da outra pessoa, tranca e abre tudo',
  site: 'Entrega o app, igual para todos',
  gateway: 'Porta de entrada da rede',
  rooms: 'Cuida da porta: freia robôs, só entram duas pessoas',
  relay: 'Carteiro: leva envelopes que não sabe abrir',
  calls: 'Empresta passagem para voz e vídeo',
  roomstate: 'Lembra quais salas existem, por pouco tempo',
  mailbox: 'Segura envelopes enquanto a rede volta',
  turn: 'Repassa a chamada sem revelar endereços',
  keys: 'Guarda os segredos do próprio servidor',
  metrics: 'Conta totais, nunca pessoas',
  channel: 'Leva o convite de uma pessoa à outra',
  watcher: 'Percebe se o site foi trocado',
  attacker: 'Tenta ler, roubar ou trocar algo',
};
