import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'link-stolen-first',
  title: 'Alguém usou o link antes da outra pessoa',
  domain: 'attacks',
  teaser: 'E se o espião abrir o convite primeiro?',
  summary:
    'O espião leu a sua conversa no WhatsApp e tem o link. Falta o código, que você disse por ligação. Ele tem três chances em um milhão de números, e no terceiro erro o convite deixa de existir.',
  steps: [
    {
      chapter: 'O espião chega antes',
      from: 'channel',
      to: 'attacker',
      kind: 'attack',
      label: 'lê o link',
      detail: 'O espião tem acesso ao app por onde você mandou o link.',
      after: [],
    },
    {
      from: 'attacker',
      to: 'rooms',
      kind: 'attack',
      label: 'quero entrar',
      detail:
        'Para o servidor, o link é de verdade. Ele chega até a porta, mas ainda não está na conversa.',
      effect: {
        type: 'checks',
        checks: ['prova do link: confere', 'código: as Salas não sabem qual é'],
      },
    },
    {
      chapter: 'Falta o código',
      from: 'attacker',
      to: 'relay',
      kind: 'attack',
      label: 'chuta 000 000',
      detail: 'Sem o código, só resta chutar.',
    },
    {
      from: 'relay',
      to: 'yourvault',
      kind: 'sealed',
      label: 'prova do código',
      detail:
        'Quem confere é o seu cofre, não o servidor. O número não bate, e ele anota um erro de três.',
      effect: {
        type: 'checks',
        checks: ['código: não confere', 'erros: 1 de 3', 'nenhuma mensagem foi enviada'],
      },
    },
    {
      from: 'yourvault',
      to: 'relay',
      kind: 'response',
      label: 'recusado',
      detail: 'O seu cofre recusa e não diz se o chute chegou perto.',
    },
    {
      from: 'relay',
      to: 'attacker',
      kind: 'response',
      label: 'recusado',
      detail:
        'O espião não aprende nada com o erro. Gravar a troca para testar códigos em casa também não funciona.',
    },
    {
      chapter: 'O convite queima',
      from: 'attacker',
      to: 'relay',
      kind: 'attack',
      label: 'mais dois chutes',
      detail: 'Ele tenta de novo e erra.',
    },
    {
      id: 'third',
      from: 'relay',
      to: 'yourvault',
      kind: 'sealed',
      label: 'prova do código',
      detail: 'Terceiro erro.',
      effect: { type: 'erased', what: 'o segredo e o código deste convite' },
    },
    {
      id: 'shut',
      from: 'yourvault',
      to: 'rooms',
      kind: 'erase',
      label: 'fecha a sala',
      detail: 'O link não abre mais nada, nem para o espião nem para a outra pessoa.',
    },
    {
      id: 'warned',
      from: 'yourvault',
      to: 'yourscreen',
      kind: 'crypto',
      label: 'aviso',
      detail:
        'A tela diz: "O convite se destruiu. Erraram o código três vezes. Para tentar de novo, crie outro convite."',
      after: ['third'],
    },
    {
      chapter: 'O limite desta proteção',
      from: 'channel',
      to: 'attacker',
      kind: 'attack',
      label: 'link e código juntos',
      detail:
        'Se você mandar o código na mesma conversa do link, o espião tem os dois e entra. A outra pessoa fica de fora e percebe. Por isso o código vai por voz.',
      after: ['shut', 'warned'],
      effect: {
        type: 'checks',
        checks: [
          'código na mesma conversa: ele entra',
          'a outra pessoa não consegue entrar e avisa você',
          'código por ligação: ele não entra',
        ],
      },
    },
  ],
});
