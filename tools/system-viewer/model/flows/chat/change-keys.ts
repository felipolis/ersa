import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'change-keys',
  title: 'A conversa troca de chave sozinha',
  domain: 'chat',
  teaser: 'E se alguém copiar a chave no meio da conversa?',
  summary:
    'A cada 50 mensagens ou 10 minutos, os aparelhos combinam uma chave nova do zero, também pós-quântica. Quem copiou as chaves do seu aparelho perde o acesso às próximas mensagens, e não abre as que já passaram. Isso vale se o espião já saiu: com ele ainda lá dentro, nenhum app protege.',
  steps: [
    {
      chapter: 'Alguém copia a chave',
      from: 'attacker',
      to: 'yourvault',
      kind: 'attack',
      label: 'copia as chaves atuais',
      detail:
        'Imagine o pior: um programa espião lê a memória do seu aparelho uma vez e leva as chaves da época 2.',
      after: [],
      effect: {
        type: 'checks',
        checks: [
          'gravações antigas: chaves já destruídas, não abrem',
          'resto da época 2: em risco',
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
        'Chegou a mensagem 50, e é a vez do seu cofre. Ele joga fora as chaves copiadas, sorteia outras e manda à outra pessoa o que falta para ela chegar à mesma chave, híbrida de novo.',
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
      detail: 'O cofre da outra pessoa confere a assinatura e entra na época 3.',
      effect: {
        type: 'crypto',
        op: 'época 2 → época 3',
        note: 'As chaves da época 2 só servem para uma mensagem atrasada, e somem na troca seguinte.',
      },
    },
    {
      from: 'theirvault',
      to: 'relay',
      kind: 'sealed',
      label: 'recebi',
      detail: 'O cofre confirma, como faz com qualquer envelope. Ninguém precisou tocar em nada.',
    },
    {
      from: 'relay',
      to: 'yourvault',
      kind: 'sealed',
      label: 'recebi',
      detail:
        'O seu cofre apaga a cópia que guardava para reenviar. Na próxima troca, quem começa é o outro lado: os dois se revezam, e assim duas trocas nunca se cruzam.',
    },
    {
      chapter: 'O espião fica para trás',
      from: 'relay',
      to: 'attacker',
      kind: 'attack',
      label: 'mensagem nova',
      detail:
        'O espião intercepta a mensagem seguinte e tenta as chaves copiadas. Não abre: ela é de outra época. Se a vez de trocar fosse da outra pessoa, ele ainda acompanharia aquela troca e ficaria para trás na sua.',
      effect: {
        type: 'blind',
        sees: 'bytes embaralhados',
        truth: 'A conversa se curou sozinha na troca de chave.',
      },
    },
  ],
});
