import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'video-call',
  title: 'Chamada de vídeo',
  domain: 'calls',
  teaser: 'Quem consegue ver ou ouvir a chamada?',
  summary:
    'Você toca em "Ligar por vídeo". O convite da chamada viaja trancado como uma mensagem e leva a chave dentro. Voz e vídeo são trancados quadro a quadro nos aparelhos e passam por um repassador que esconde o IP de um do outro.',
  steps: [
    {
      chapter: 'Chamar a outra pessoa',
      from: 'yourscreen',
      to: 'yourvault',
      kind: 'crypto',
      label: 'ligar por vídeo',
      detail:
        'Você toca em "Ligar por vídeo" e permite câmera e microfone. O cofre sorteia uma chave que só serve para esta chamada.',
      after: [],
      effect: {
        type: 'crypto',
        op: 'sorteia a chave da chamada',
        note: 'Dela saem quatro: a sua voz, a sua imagem, a voz e a imagem da outra pessoa. Todas morrem quando a chamada acaba.',
      },
    },
    {
      from: 'yourvault',
      to: 'relay',
      kind: 'sealed',
      label: 'envelope',
      detail:
        'O convite da chamada vai pela mesma linha das mensagens, com a chave dentro. Como a conversa já é pós-quântica, a chamada também é.',
      effect: {
        type: 'blind',
        sees: 'mais um envelope',
        truth: 'É uma chamada tocando, com a chave dela dentro.',
      },
    },
    {
      from: 'relay',
      to: 'theirvault',
      kind: 'sealed',
      label: 'envelope',
      detail: 'O cofre da outra pessoa abre o envelope e guarda a chave da chamada.',
    },
    {
      from: 'theirvault',
      to: 'theirscreen',
      kind: 'crypto',
      label: 'chamada tocando',
      detail: 'A tela da outra pessoa toca por até 45 segundos. Ela atende.',
    },
    {
      from: 'theirscreen',
      to: 'theirvault',
      kind: 'crypto',
      label: 'atender',
      detail: 'O cofre da outra pessoa responde que atendeu.',
    },
    {
      from: 'theirvault',
      to: 'yourvault',
      kind: 'sealed',
      label: 'atendi',
      detail: 'A resposta volta trancada, pelo mesmo caminho das mensagens.',
    },
    {
      chapter: 'Pegar passagem',
      from: 'yourvault',
      to: 'calls',
      kind: 'request',
      label: 'passagem de chamada',
      detail:
        'O cofre mostra um passe de 60 segundos e pede acesso ao repassador (TURN). A outra pessoa faz o mesmo do lado dela.',
      effect: {
        type: 'checks',
        checks: ['passe assinado pelas Salas', 'primeira vez que é usado', 'vale só para chamadas'],
      },
    },
    {
      id: 'ticket',
      from: 'calls',
      to: 'yourvault',
      kind: 'response',
      label: 'senha de 4 horas',
      detail:
        'Volta uma senha temporária. O repassador confere essa senha sozinho, sem guardar cadastro.',
    },
    {
      chapter: 'Conversar ao vivo',
      from: 'yourvault',
      to: 'turn',
      kind: 'sealed',
      label: 'voz e vídeo trancados',
      detail:
        'Cada quadro é trancado no aparelho com SFrame antes de entrar na chamada. É uma segunda tranca, por dentro da que o navegador já usa.',
      after: ['ticket'],
      effect: { type: 'blind', sees: 'um fluxo de bytes', truth: 'O seu rosto e a sua voz.' },
    },
    {
      from: 'turn',
      to: 'theirvault',
      kind: 'sealed',
      label: 'voz e vídeo trancados',
      detail:
        'O repassador entrega à outra pessoa. Para ela, o endereço do outro lado é o do repassador, nunca o seu IP.',
      effect: {
        type: 'crypto',
        op: 'abre quadro a quadro',
        note: 'Quadro trocado ou repetido no caminho é jogado fora.',
      },
    },
    {
      from: 'theirvault',
      to: 'theirscreen',
      kind: 'crypto',
      label: 'seu vídeo',
      detail: 'A imagem aparece. O caminho de volta, até você, é igual, no sentido contrário.',
    },
  ],
});
