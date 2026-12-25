import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'send-file',
  title: 'Você manda uma foto',
  domain: 'chat',
  teaser: 'A foto fica guardada em algum lugar?',
  summary:
    'No servidor, não. A foto é trancada no seu aparelho e atravessa o servidor em pedaços, direto para a outra pessoa. O Mensageiro passa cada pedaço adiante e esquece. Não existe depósito, nuvem nem link de arquivo.',
  steps: [
    {
      chapter: 'Preparar no aparelho',
      from: 'yourscreen',
      to: 'yourvault',
      kind: 'crypto',
      label: 'foto.jpg · 3,2 MB',
      detail:
        'Antes de tudo, a foto é redesenhada, e os dados escondidos ficam para trás: local, horário e modelo do celular. Depois ela é cortada em pedaços, trancados com uma chave sorteada só para esse arquivo.',
      after: [],
      work: 700,
      effect: {
        type: 'crypto',
        op: 'limpa, corta e tranca',
        note: 'Sem GPS e sem modelo do celular. AES-256 em pedaços de 64 KB, e o último é completado até o mesmo tamanho.',
      },
    },
    {
      chapter: 'Mandar a chave',
      from: 'yourvault',
      to: 'relay',
      kind: 'sealed',
      label: 'envelope',
      detail:
        'A chave da foto vai dentro de uma mensagem normal, trancada. O servidor leva a chave sem saber que é uma chave.',
      effect: {
        type: 'blind',
        sees: '4.096 bytes',
        truth: 'A chave, o nome e o tamanho da foto.',
      },
    },
    {
      from: 'relay',
      to: 'theirvault',
      kind: 'sealed',
      label: 'envelope',
      detail:
        'O cofre da outra pessoa abre a mensagem. Foto de até 10 MB vem sozinha. O resto espera um toque em "Baixar".',
    },
    {
      id: 'ready',
      from: 'theirvault',
      to: 'relay',
      kind: 'sealed',
      label: 'pode mandar',
      detail:
        'A foto só sai do seu aparelho quando o outro lado pede. Se a outra pessoa estiver sem internet, a foto espera com você, e não no servidor.',
    },
    {
      chapter: 'Atravessar sem parar',
      from: 'yourvault',
      to: 'relay',
      kind: 'sealed',
      label: 'pedaços 1 a 8',
      detail:
        'Os pedaços saem em fila. O seu cofre só manda os próximos depois que os anteriores chegaram, então o servidor nunca tem o arquivo inteiro.',
      after: ['ready'],
      work: 500,
      effect: {
        type: 'blind',
        sees: 'no máximo 512 KB de passagem',
        truth: 'Um pedacinho trancado da sua foto.',
      },
    },
    {
      from: 'relay',
      to: 'theirvault',
      kind: 'sealed',
      label: 'pedaços 1 a 8',
      detail:
        'Cada pedaço é repassado e esquecido. O cofre da outra pessoa confere um por um. Pedaço trocado ou fora de ordem é recusado.',
    },
    {
      from: 'theirvault',
      to: 'relay',
      kind: 'sealed',
      label: 'recebi até o 8',
      detail:
        'A confirmação libera os próximos. Se a rede cair no meio, a foto continua do pedaço que faltou, sem começar de novo.',
    },
    {
      from: 'relay',
      to: 'yourvault',
      kind: 'sealed',
      label: 'mande os próximos',
      detail: 'A fila segue assim até o último pedaço.',
    },
    {
      chapter: 'Mostrar',
      from: 'theirvault',
      to: 'theirscreen',
      kind: 'crypto',
      label: 'foto aberta',
      detail:
        'A foto aparece na tela. No aparelho ela fica trancada e some com a conversa, a não ser que a outra pessoa toque em "Salvar". No servidor não sobrou nada para apagar.',
    },
  ],
});
