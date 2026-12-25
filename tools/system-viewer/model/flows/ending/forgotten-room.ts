import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'forgotten-room',
  title: 'Convite que ninguém abriu',
  domain: 'ending',
  teaser: 'E se a outra pessoa nunca abrir o link?',
  summary:
    'Você cria a sala, manda o link e a outra pessoa não aparece. Ninguém precisa lembrar de apagar: tudo no servidor nasce com prazo de validade.',
  steps: [
    {
      chapter: 'A sala espera',
      from: 'rooms',
      to: 'roomstate',
      kind: 'write',
      label: 'prazo de 24 h',
      detail:
        'A sala já nasceu com hora para sumir. Quem conta o tempo é a própria memória, e não um programa de limpeza que poderia falhar.',
      after: [],
      effect: { type: 'memory', key: 'room:{7Qm4…}', op: 'expire', value: '24 h' },
    },
    {
      chapter: 'O prazo acaba',
      from: 'yourvault',
      to: 'yourscreen',
      kind: 'erase',
      label: 'o convite venceu',
      detail:
        'O seu cofre também olha o relógio. Passadas 24 horas, ele destrói o segredo do convite e a tela avisa.',
      effect: { type: 'erased', what: 'o segredo e o código deste convite' },
    },
    {
      chapter: 'A outra pessoa chega tarde',
      from: 'theirvault',
      to: 'rooms',
      kind: 'request',
      label: 'quero entrar',
      detail:
        'No dia seguinte a outra pessoa toca no link. O aparelho dela calcula a sala, mas ela não existe mais.',
    },
    {
      from: 'rooms',
      to: 'theirvault',
      kind: 'response',
      label: 'não existe',
      detail:
        'A resposta é a mesma para sala vencida, cancelada ou que nunca existiu. Assim ninguém descobre quais salas já existiram.',
    },
    {
      from: 'theirvault',
      to: 'theirscreen',
      kind: 'crypto',
      label: 'peça outro link',
      detail: 'A tela diz: "Este convite não existe mais. Ele venceu ou foi cancelado."',
    },
  ],
});
