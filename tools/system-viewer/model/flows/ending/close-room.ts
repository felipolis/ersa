import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'close-room',
  title: 'Encerrar a conversa',
  domain: 'ending',
  teaser: 'O que sobra depois que alguém toca em "Encerrar conversa"?',
  summary:
    'Qualquer um dos dois pode encerrar. As chaves são destruídas nos aparelhos e a sala some do servidor. Se alguém tiver gravado os envelopes, não existe mais chave para abrir.',
  steps: [
    {
      chapter: 'Destruir no seu aparelho',
      from: 'yourscreen',
      to: 'yourvault',
      kind: 'crypto',
      label: 'encerrar e apagar',
      detail:
        'Você toca em "Encerrar conversa" e confirma. O app avisa que não dá para desfazer. O seu cofre apaga tudo antes mesmo de o servidor responder.',
      after: [],
      effect: { type: 'erased', what: 'todas as chaves, mensagens e fotos do seu aparelho' },
    },
    {
      chapter: 'Destruir no servidor',
      from: 'yourvault',
      to: 'rooms',
      kind: 'request',
      label: 'destrói a sala',
      detail:
        'O pedido leva a chave do seu lugar. Só quem está sentado na sala consegue acabar com ela.',
    },
    {
      from: 'rooms',
      to: 'roomstate',
      kind: 'erase',
      label: 'apaga a sala',
      detail: 'Somem os lugares e as duas metades de chave. É apagado mesmo, sem lixeira.',
      effect: { type: 'erased', what: 'room:{7Qm4…} e as metades de chave' },
    },
    {
      from: 'rooms',
      to: 'mailbox',
      kind: 'erase',
      label: 'apaga as caixas',
      detail: 'Envelope que ainda esperava entrega some junto.',
      effect: { type: 'erased', what: 'inbox:{7Qm4…} dos dois lados' },
    },
    {
      id: 'told',
      from: 'rooms',
      to: 'relay',
      kind: 'request',
      label: 'a sala acabou',
      detail: 'As Salas avisam o Mensageiro, que ainda tem a outra pessoa na linha.',
    },
    {
      chapter: 'Avisar o outro lado',
      from: 'relay',
      to: 'theirvault',
      kind: 'response',
      label: 'acabou',
      detail:
        'O cofre da outra pessoa destrói tudo ao receber o aviso. Honestidade: quem invadisse o servidor também poderia encerrar uma conversa. Ler, não.',
      effect: { type: 'erased', what: 'todas as chaves, mensagens e fotos do outro aparelho' },
    },
    {
      from: 'theirvault',
      to: 'theirscreen',
      kind: 'erase',
      label: 'evaporou',
      detail:
        'A conversa some da tela da outra pessoa. Uma foto de tela feita antes continua existindo: nenhum app impede isso.',
    },
    {
      from: 'relay',
      to: 'metrics',
      kind: 'request',
      label: '−1 conexão',
      detail: 'Só um total muda no painel. Não vai o nome da sala nem o de ninguém.',
      after: ['told'],
    },
  ],
});
