import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'change-keys',
  title: 'A conversa troca de chave sozinha',
  domain: 'chat',
  teaser: 'E se alguém copiar a chave no meio da conversa?',
  summary:
    'A cada 50 mensagens ou 10 minutos, os aparelhos combinam uma chave nova do zero, também pós-quântica. Quem roubou a chave antiga perde o acesso às próximas mensagens, e não abre as que já passaram.',
  steps: [
    {
      chapter: 'Alguém copia a chave',
      from: 'attacker',
      to: 'yourvault',
      kind: 'attack',
      label: 'copia a chave atual',
      detail:
        'Imagine o pior: um programa espião lê a memória do seu aparelho uma vez e leva a chave da época 1.',
      after: [],
      effect: {
        type: 'checks',
        checks: [
          'mensagens antigas: chaves já destruídas, não abrem',
          'mensagens da época 1: em risco',
          'próxima época: ainda não existe',
        ],
      },
    },
    {
      chapter: 'Combinar uma chave nova',
      from: 'yourvault',
      to: 'relay',
      kind: 'sealed',
      label: 'troca de chave',
      detail:
        'Chegou a mensagem 50. O seu cofre sorteia chaves novas e manda à outra pessoa o que falta para ela chegar à mesma chave, híbrida de novo. Na próxima vez, quem começa é o outro lado.',
      work: 500,
      effect: {
        type: 'blind',
        sees: '3 envelopes de 4.096 bytes',
        truth: 'Uma troca de chave completa: X25519 + ML-KEM-768.',
      },
    },
    {
      from: 'relay',
      to: 'theirvault',
      kind: 'sealed',
      label: 'troca de chave',
      detail: 'O cofre da outra pessoa confere a assinatura e entra na época 2.',
      effect: {
        type: 'crypto',
        op: 'época 1 → época 2',
        note: 'As chaves da época 1 são destruídas nos dois aparelhos.',
      },
    },
    {
      from: 'theirvault',
      to: 'relay',
      kind: 'sealed',
      label: 'época 2, ok',
      detail: 'A outra pessoa confirma, e a conversa segue. Ninguém precisou tocar em nada.',
    },
    {
      from: 'relay',
      to: 'yourvault',
      kind: 'sealed',
      label: 'época 2, ok',
      detail: 'O seu cofre destrói o que restava da época 1.',
    },
    {
      chapter: 'O espião fica para trás',
      from: 'relay',
      to: 'attacker',
      kind: 'attack',
      label: 'mensagem 51',
      detail:
        'O espião intercepta a mensagem 51 e tenta a chave roubada. Não abre: ela é de outra época. Isso vale se o espião já saiu do aparelho; com ele ainda lá dentro, nenhum app protege.',
      effect: {
        type: 'blind',
        sees: 'bytes embaralhados',
        truth: 'A conversa se curou sozinha na troca de chave.',
      },
    },
  ],
});
