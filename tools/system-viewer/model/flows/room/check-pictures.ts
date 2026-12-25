import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'check-pictures',
  title: 'Sem código: conferir as 4 figuras',
  domain: 'room',
  teaser: 'Como ter certeza de que é mesmo a outra pessoa do outro lado?',
  summary:
    'Se você desligou o código para entrar mais rápido, o app não tem como saber quem chegou. Quem sabe é você. As quatro figuras permitem conferir por voz, por outro canal, que os dois aparelhos têm a mesma chave e que não há ninguém no meio.',
  steps: [
    {
      chapter: 'Sortear sem trapaça',
      from: 'yourvault',
      to: 'theirvault',
      kind: 'sealed',
      label: 'promessa de um número',
      detail:
        'Cada cofre sorteia um número. O seu manda primeiro só a impressão digital do dele: uma promessa de que não vai mudar de ideia.',
      after: [],
      effect: {
        type: 'crypto',
        op: 'guarda a promessa',
        note: 'Sem isso, alguém no meio poderia testar números até as figuras dos dois lados ficarem iguais.',
      },
    },
    {
      from: 'theirvault',
      to: 'yourvault',
      kind: 'sealed',
      label: 'número dela',
      detail: 'O cofre da outra pessoa responde com o número que sorteou.',
    },
    {
      id: 'revealed',
      from: 'yourvault',
      to: 'theirvault',
      kind: 'sealed',
      label: 'seu número',
      detail: 'Agora o seu cofre revela o número, e o outro lado confere com a promessa.',
      effect: {
        type: 'checks',
        checks: ['número = promessa', 'um espião no meio só tem uma tentativa em 16 milhões'],
      },
    },
    {
      id: 'mine',
      chapter: 'Ver as figuras',
      from: 'yourvault',
      to: 'yourscreen',
      kind: 'crypto',
      label: '🐢 🎸 🍄 🚀',
      detail:
        'Da chave da conversa e dos dois números saem quatro figuras com nome: Tartaruga, Guitarra, Cogumelo e Foguete.',
      effect: {
        type: 'crypto',
        op: 'chave → 4 figuras',
        note: 'Chave diferente dá figuras diferentes. As figuras não revelam a chave.',
      },
    },
    {
      id: 'theirs',
      from: 'theirvault',
      to: 'theirscreen',
      kind: 'crypto',
      label: '🐢 🎸 🍄 🚀',
      detail: 'O cofre da outra pessoa faz a mesma conta e mostra as mesmas figuras.',
      after: ['revealed'],
    },
    {
      chapter: 'Falar por outro canal',
      from: 'yourscreen',
      to: 'channel',
      kind: 'request',
      label: 'liga para a outra pessoa',
      detail:
        'Você liga e diz as figuras em ordem. Precisa ser fora do Ersa e num canal em que você reconheça a pessoa, como a voz.',
      after: ['mine', 'theirs'],
    },
    {
      from: 'channel',
      to: 'theirscreen',
      kind: 'request',
      label: '"tartaruga, guitarra…"',
      detail: 'A outra pessoa ouve e compara com as figuras da tela dela.',
      effect: {
        type: 'checks',
        checks: [
          'tartaruga = tartaruga',
          'guitarra = guitarra',
          'cogumelo = cogumelo',
          'foguete = foguete',
        ],
      },
    },
    {
      chapter: 'Responder na tela',
      from: 'theirscreen',
      to: 'theirvault',
      kind: 'crypto',
      label: 'são iguais',
      detail:
        'A outra pessoa toca em "São iguais", e você também. Cada tela guarda a própria resposta. Até lá, um lembrete fica no topo.',
      effect: {
        type: 'checks',
        checks: ['iguais: conversa conferida', 'diferentes: a conversa é destruída na hora'],
      },
    },
  ],
});
