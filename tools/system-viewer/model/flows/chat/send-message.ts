import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'send-message',
  title: 'Você manda uma mensagem',
  domain: 'chat',
  teaser: 'O que o servidor vê quando você escreve "Cheguei"?',
  summary:
    'Você escreve "Cheguei". O cofre tranca o texto com uma chave que só serve para esta mensagem e completa o envelope até um tamanho padrão. O Mensageiro leva até a outra pessoa e esquece. Ele nunca soube o que levou.',
  steps: [
    {
      chapter: 'Trancar no aparelho',
      from: 'yourscreen',
      to: 'yourvault',
      kind: 'crypto',
      label: '"Cheguei"',
      detail: 'O texto sai da tela e entra no cofre. É a única peça que toca nas chaves.',
      after: [],
      effect: {
        type: 'crypto',
        op: 'tranca a mensagem 7',
        note: 'Uma chave por mensagem, destruída logo depois do uso. O envelope é completado até 4.096 bytes.',
      },
    },
    {
      chapter: 'Atravessar o servidor',
      from: 'yourvault',
      to: 'gateway',
      kind: 'sealed',
      label: 'envelope',
      detail:
        'O envelope sai pela linha que já está aberta. Um "oi" e um parágrafo têm o mesmo tamanho, então nem o tamanho entrega o assunto.',
      payload: { numero: 7, bytes: 4096, conteudo: '9c41e07b…' },
      effect: { type: 'blind', sees: '4.096 bytes embaralhados', truth: '"Cheguei"' },
    },
    {
      from: 'gateway',
      to: 'relay',
      kind: 'sealed',
      label: 'envelope',
      detail:
        'O gateway repassa ao Mensageiro. Quem enviou não vem escrito no envelope: vem da linha aberta com o passe, e isso não dá para falsificar.',
      effect: {
        type: 'checks',
        checks: [
          'linha aberta com passe válido',
          'dentro do ritmo de envio',
          'tamanho dentro do limite',
        ],
      },
    },
    {
      from: 'relay',
      to: 'mailbox',
      kind: 'write',
      label: 'guarda até entregar',
      detail:
        'Uma cópia trancada fica na memória até a outra pessoa confirmar. É a garantia contra uma queda de rede bem nessa hora.',
      effect: {
        type: 'memory',
        key: 'inbox:{7Qm4…}:guest',
        op: 'push',
        value: 'envelope 7 · some em 10 min',
      },
    },
    {
      from: 'relay',
      to: 'theirvault',
      kind: 'sealed',
      label: 'envelope',
      detail:
        'O envelope chega ao cofre da outra pessoa, que confere a assinatura e abre com a chave da mensagem 7.',
      effect: {
        type: 'crypto',
        op: 'abre a mensagem 7',
        note: 'Se um único byte tivesse sido trocado no caminho, não abriria. Depois de abrir, a chave é destruída.',
      },
    },
    {
      chapter: 'Mostrar e esquecer',
      from: 'theirvault',
      to: 'theirscreen',
      kind: 'crypto',
      label: '"Cheguei"',
      detail: 'O texto aparece na tela da outra pessoa.',
    },
    {
      from: 'theirvault',
      to: 'relay',
      kind: 'sealed',
      label: 'recebi',
      detail: 'O cofre da outra pessoa guarda a mensagem e confirma que chegou.',
    },
    {
      from: 'relay',
      to: 'mailbox',
      kind: 'erase',
      label: 'apaga o envelope',
      detail:
        'Entregue, o envelope sai da memória na hora. No servidor não sobra histórico nem cópia.',
      effect: { type: 'erased', what: 'inbox:{7Qm4…}:guest · envelope 7' },
    },
    {
      from: 'relay',
      to: 'yourvault',
      kind: 'sealed',
      label: 'entregue',
      detail: 'Você recebe a confirmação, e a gota ao lado da hora vira duas: "Entregue".',
    },
  ],
});
