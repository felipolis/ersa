import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'network-drop',
  title: 'A internet da outra pessoa caiu',
  domain: 'resilience',
  teaser: 'A mensagem se perde se a outra pessoa entrar num túnel?',
  summary:
    'A outra pessoa entra num túnel bem quando você manda duas mensagens. Os envelopes esperam na memória por até 10 minutos, e uma cópia fica com você. Quando a rede volta, o aparelho dela recebe o que faltou, em ordem e sem repetir.',
  steps: [
    {
      chapter: 'A outra pessoa some',
      from: 'yourvault',
      to: 'relay',
      kind: 'sealed',
      label: 'envelopes 8 e 9',
      detail:
        'Você manda duas mensagens. A linha da outra pessoa caiu há dois segundos. O seu cofre só esquece um envelope quando souber que ele chegou.',
      after: [],
    },
    {
      from: 'relay',
      to: 'mailbox',
      kind: 'write',
      label: 'guarda 10 min',
      detail: 'Os envelopes esperam na memória, trancados e com prazo. Cabem 128 por pessoa.',
      effect: {
        type: 'memory',
        key: 'inbox:{7Qm4…}:guest',
        op: 'push',
        value: 'envelopes 8 e 9 · somem em 10 min',
      },
    },
    {
      from: 'relay',
      to: 'yourvault',
      kind: 'response',
      label: 'enviada, não entregue',
      detail:
        'A mensagem fica com uma gota só: "Enviada". Pouco depois, o topo da tela avisa: "saiu, mas pode voltar".',
    },
    {
      chapter: 'A outra pessoa volta',
      from: 'theirvault',
      to: 'rooms',
      kind: 'request',
      label: 'voltei',
      detail:
        'O aparelho tenta sozinho, a cada poucos segundos, e mostra a chave do lugar dela, que ficou no cofre. O convite não é usado de novo.',
    },
    {
      from: 'rooms',
      to: 'theirvault',
      kind: 'response',
      label: 'passe de 60 s',
      detail: 'O lugar ainda é dela, então recebe um passe novo.',
    },
    {
      from: 'theirvault',
      to: 'relay',
      kind: 'request',
      label: 'entra com o passe',
      detail: 'Abre uma linha nova com o Mensageiro.',
      effect: {
        type: 'checks',
        checks: ['passe assinado pelas Salas', 'primeira vez que é usado', 'sala ainda existe'],
      },
    },
    {
      from: 'relay',
      to: 'mailbox',
      kind: 'read',
      label: 'o que esperava?',
      detail: 'O Mensageiro pega os envelopes guardados.',
      effect: {
        type: 'memory',
        key: 'inbox:{7Qm4…}:guest',
        op: 'get',
        value: 'envelopes 8 e 9',
      },
    },
    {
      from: 'relay',
      to: 'theirvault',
      kind: 'sealed',
      label: 'envelopes 8 e 9',
      detail:
        'Chegam em ordem. Se um viesse repetido, o cofre ignoraria: cada envelope tem um número, e ele sabe quais já abriu.',
    },
    {
      from: 'theirvault',
      to: 'relay',
      kind: 'sealed',
      label: 'recebi até o 9',
      detail: 'O cofre só confirma depois de guardar as mensagens no aparelho.',
    },
    {
      from: 'relay',
      to: 'mailbox',
      kind: 'erase',
      label: 'apaga os dois',
      detail: 'Confirmados, somem da memória.',
      effect: { type: 'erased', what: 'inbox:{7Qm4…}:guest · envelopes 8 e 9' },
    },
    {
      chapter: 'E se passasse de 10 minutos?',
      from: 'yourvault',
      to: 'relay',
      kind: 'sealed',
      label: 'envelopes 8 e 9 de novo',
      detail:
        'O servidor teria apagado os dois, mas a sua cópia não. O seu cofre manda de novo assim que a outra pessoa volta. O limite é 1 hora fora: depois disso a conversa evapora.',
    },
  ],
});
