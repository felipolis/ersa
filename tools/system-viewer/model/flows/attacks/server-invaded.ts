import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'server-invaded',
  title: 'Invadiram o servidor do Ersa',
  domain: 'attacks',
  teaser: 'O que um invasor leva se dominar o servidor inteiro?',
  summary:
    'O projeto parte da ideia de que o servidor vai ser invadido um dia. O invasor não lê mensagens, não acha histórico e não consegue se passar por ninguém. Ele vê que duas conexões existem e quando falam, e isso é dito com honestidade.',
  steps: [
    {
      chapter: 'Entrar',
      from: 'attacker',
      to: 'relay',
      kind: 'attack',
      label: 'domina o Mensageiro',
      detail: 'O invasor controla o serviço que carrega as mensagens.',
      after: [],
    },
    {
      chapter: 'Procurar histórico',
      from: 'relay',
      to: 'mailbox',
      kind: 'read',
      label: 'lê as caixas',
      detail:
        'Ele abre a memória atrás de conversas. Encontra só envelopes de poucos segundos, que ainda não foram confirmados.',
      effect: {
        type: 'blind',
        sees: '2 envelopes de 4.096 bytes',
        truth: 'Não há histórico, porque nada é guardado.',
      },
    },
    {
      from: 'relay',
      to: 'roomstate',
      kind: 'attack',
      label: 'quer as metades de chave',
      detail:
        'Ele tenta ler as metades de chave que ficam no servidor. A senha do Mensageiro não abre isso. E, mesmo que abrisse, a outra metade está em cada aparelho.',
      effect: {
        type: 'blind',
        sees: 'acesso negado',
        truth: 'Metade de uma chave, que sozinha não abre nada.',
      },
    },
    {
      chapter: 'Tentar se meter no meio',
      from: 'relay',
      to: 'yourvault',
      kind: 'attack',
      label: 'cadeados falsos',
      detail:
        'Numa sala nova, ele troca os cadeados da outra pessoa pelos dele, para ler tudo e repassar.',
      effect: {
        type: 'checks',
        checks: [
          'carimbo do convite: não confere',
          'seu cofre recusa e conta um erro',
          'o servidor nunca viu o segredo do convite',
        ],
      },
    },
    {
      from: 'yourvault',
      to: 'yourscreen',
      kind: 'crypto',
      label: 'erraram o código',
      detail:
        'A tela mostra quantas tentativas restam. No terceiro erro o convite se destrói. A conversa não começa com ele, e o app nunca continua sem criptografia.',
    },
    {
      chapter: 'O que ele consegue ver',
      from: 'relay',
      to: 'attacker',
      kind: 'attack',
      label: 'horários e volume',
      detail:
        'Honestidade: enquanto estiver lá dentro, ele vê que duas conexões trocam envelopes e em que momento. Dominando também o gateway, vê os IPs. Contra isso, você pode usar o Tor.',
      effect: {
        type: 'checks',
        checks: [
          'vê: duas conexões, horários, quantidade',
          'não vê: texto, fotos, voz, nomes',
          'não acha: conversas passadas',
        ],
      },
    },
  ],
});
