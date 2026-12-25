// Every flow, grouped by domain in the order the picker shows them.
import type { Flow, FlowDomain } from '../schema.ts';
import { flows as attacks } from './attacks/index.ts';
import { flows as calls } from './calls/index.ts';
import { flows as chat } from './chat/index.ts';
import { flows as ending } from './ending/index.ts';
import { flows as resilience } from './resilience/index.ts';
import { flows as room } from './room/index.ts';

export const domainLabels: Record<FlowDomain, string> = {
  room: 'Abrir a conversa',
  chat: 'Conversar',
  calls: 'Chamadas',
  ending: 'Encerrar',
  attacks: 'E se alguém atacar?',
  resilience: 'Quando algo falha',
};

export const flows: readonly Flow[] = [
  ...room,
  ...chat,
  ...calls,
  ...ending,
  ...attacks,
  ...resilience,
];
