import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'last-hour',
  title: 'O dia da conversa acaba',
  domain: 'ending',
  teaser: 'O que acontece quando a conversa completa 24 horas?',
  summary:
    'Uma conversa dura no máximo 24 horas, contadas de quando a outra pessoa entrou. Na última hora as duas telas avisam. No fim, os aparelhos e o servidor apagam cada um a sua parte, sem precisar combinar.',
  steps: [
    {
      id: 'warned',
      chapter: 'Falta uma hora',
      from: 'yourvault',
      to: 'yourscreen',
      kind: 'crypto',
      label: 'a conversa some em 1 h',
      detail: 'A tela avisa: "Guarde agora o que precisar". Dá tempo de salvar uma foto.',
      after: [],
    },
    {
      id: 'warned-too',
      from: 'theirvault',
      to: 'theirscreen',
      kind: 'crypto',
      label: 'a conversa some em 1 h',
      detail: 'A outra pessoa vê o mesmo aviso, na mesma hora. O relógio que vale é o do servidor.',
      after: [],
    },
    {
      id: 'gone',
      chapter: 'O prazo acaba',
      from: 'yourvault',
      to: 'yourscreen',
      kind: 'erase',
      label: 'o dia acabou',
      detail:
        'O cofre apaga tudo quando chega a hora, mesmo que o aparelho esteja sem internet e o servidor não diga nada.',
      after: ['warned', 'warned-too'],
      effect: { type: 'erased', what: 'todas as chaves, mensagens e fotos do seu aparelho' },
    },
    {
      id: 'gone-too',
      from: 'theirvault',
      to: 'theirscreen',
      kind: 'erase',
      label: 'o dia acabou',
      detail: 'O mesmo acontece do outro lado.',
      after: ['warned', 'warned-too'],
      effect: { type: 'erased', what: 'todas as chaves, mensagens e fotos do outro aparelho' },
    },
    {
      chapter: 'O servidor esquece',
      from: 'rooms',
      to: 'roomstate',
      kind: 'erase',
      label: 'prazo vencido',
      detail:
        'A sala foi escrita com hora para sumir. A memória apaga sozinha, e não há cópia em disco.',
      after: ['gone', 'gone-too'],
      effect: { type: 'erased', what: 'room:{7Qm4…}' },
    },
  ],
});
