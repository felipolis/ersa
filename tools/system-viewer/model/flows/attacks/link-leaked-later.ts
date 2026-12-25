import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'link-leaked-later',
  title: 'O link vazou depois da conversa',
  domain: 'attacks',
  teaser: 'Acharam o convite no WhatsApp da outra pessoa. Dá para ler a conversa?',
  summary:
    'É o ponto fraco do projeto que inspirou o Ersa: lá, a chave sai direto do link, então quem tem o link e a gravação lê tudo. Aqui o link só abre a porta uma vez. A chave de verdade nasce depois e não está nele.',
  steps: [
    {
      chapter: 'O link aparece',
      from: 'channel',
      to: 'attacker',
      kind: 'attack',
      label: 'link antigo',
      detail: 'Semanas depois, alguém acha o link no histórico do WhatsApp da outra pessoa.',
      after: [],
    },
    {
      chapter: 'Tentar entrar na sala',
      from: 'attacker',
      to: 'rooms',
      kind: 'attack',
      label: 'quero entrar',
      detail: 'Ele tenta usar o convite.',
    },
    {
      from: 'rooms',
      to: 'attacker',
      kind: 'response',
      label: 'não existe',
      detail: 'O convite só valia uma vez, e a sala já nem existe.',
    },
    {
      chapter: 'Tentar abrir a gravação',
      from: 'attacker',
      to: 'gateway',
      kind: 'attack',
      label: 'gravação + link',
      detail:
        'Digamos que ele também tenha gravado a rede naquele dia. Junta o segredo do convite com a gravação e tenta abrir.',
      work: 600,
      effect: {
        type: 'checks',
        checks: [
          'segredo do convite: ele tem',
          'X25519 e ML-KEM: chaves sorteadas na hora e já destruídas',
          'resultado: não abre',
        ],
      },
    },
  ],
});
