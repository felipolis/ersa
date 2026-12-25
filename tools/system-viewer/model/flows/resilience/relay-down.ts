import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'relay-down',
  title: 'Um servidor parou no meio da conversa',
  domain: 'resilience',
  teaser: 'A conversa acaba se a máquina que a carrega desligar?',
  summary:
    'O Mensageiro roda em várias cópias. Uma delas para de repente. Os aparelhos reconectam em outra cópia em poucos segundos, e a conversa continua, porque as chaves estão nos aparelhos e não no servidor.',
  steps: [
    {
      chapter: 'A cópia 1 para',
      from: 'relay',
      to: 'gateway',
      kind: 'response',
      label: 'sem resposta',
      detail:
        'A cópia 1 do Mensageiro caiu. O gateway percebe em segundos e para de mandar gente para ela.',
      after: [],
    },
    {
      from: 'gateway',
      to: 'yourvault',
      kind: 'response',
      label: 'linha caiu',
      detail:
        'O seu aparelho percebe e tenta de novo, com uma espera curta e sorteada, para não chegarem todos juntos.',
    },
    {
      chapter: 'Reconectar em outra',
      from: 'yourvault',
      to: 'gateway',
      kind: 'request',
      label: 'voltei',
      detail: 'Com um passe novo, pede uma linha. O gateway escolhe a cópia 2.',
    },
    {
      from: 'gateway',
      to: 'relay',
      kind: 'request',
      label: 'voltei → cópia 2',
      detail: 'A cópia 2 nunca viu essa conversa, e não precisa: ela só carrega envelopes.',
    },
    {
      from: 'relay',
      to: 'mailbox',
      kind: 'read',
      label: 'envelopes pendentes',
      detail:
        'O que não tinha sido confirmado está na memória que as cópias dividem, copiada em três máquinas.',
      effect: {
        type: 'memory',
        key: 'inbox:{7Qm4…}:guest',
        op: 'get',
        value: '1 envelope esperando',
      },
    },
    {
      chapter: 'Seguir conversando',
      from: 'relay',
      to: 'theirvault',
      kind: 'sealed',
      label: 'envelope',
      detail:
        'A outra pessoa também reconectou e recebe o que faltava. Na tela, foi só um "Sem conexão. Tentando de novo…" rápido.',
    },
    {
      from: 'theirvault',
      to: 'theirscreen',
      kind: 'crypto',
      label: 'mensagem aberta',
      detail:
        'Se a memória principal cair, outra assume em segundos. Se as três caírem juntas, as conversas acabam e é preciso criar outro convite. Ninguém leria nada.',
    },
  ],
});
