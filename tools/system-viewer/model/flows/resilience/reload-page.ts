import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'reload-page',
  title: 'Você recarregou a página',
  domain: 'resilience',
  teaser: 'Como a conversa volta, se nada fica guardado?',
  summary:
    'O celular fecha páginas que ficam em segundo plano. Para a conversa não se perder, o cofre deixa tudo trancado no aparelho e divide a chave: metade fica com você, metade com o servidor. Nenhuma das duas abre nada sozinha, e a do servidor some 1 hora depois que você sai.',
  steps: [
    {
      chapter: 'Dividir a chave',
      from: 'yourvault',
      to: 'rooms',
      kind: 'request',
      label: 'metade da chave',
      detail:
        'Logo na criação da sala, o cofre sorteia duas metades. Uma vai para o servidor. A outra fica no aparelho, junto do que ela ajuda a trancar.',
      after: [],
    },
    {
      from: 'rooms',
      to: 'roomstate',
      kind: 'write',
      label: 'guarda a metade',
      detail: 'O servidor tem só um número. O arquivo trancado nunca sai do seu aparelho.',
      effect: {
        type: 'memory',
        key: 'share:{7Qm4…}:host',
        op: 'set',
        value: 'metade da chave · some 1 h depois da sua saída',
      },
    },
    {
      chapter: 'Enquanto você está conectado',
      from: 'relay',
      to: 'roomstate',
      kind: 'write',
      label: 'ainda está aqui',
      detail:
        'De tempos em tempos, o Mensageiro empurra o prazo para a frente. A senha dele no Redis deixa renovar, mas não deixa ler a metade.',
      effect: { type: 'memory', key: 'share:{7Qm4…}:host', op: 'expire', value: 'mais 1 h' },
    },
    {
      chapter: 'A página some',
      from: 'yourscreen',
      to: 'yourvault',
      kind: 'erase',
      label: 'página fechada',
      detail:
        'O cofre guarda cada passo no aparelho antes de enviar qualquer coisa. Por isso, a página pode sumir a qualquer momento sem estragar a conversa.',
      effect: { type: 'erased', what: 'tudo o que estava aberto na memória' },
    },
    {
      chapter: 'Voltar',
      from: 'yourvault',
      to: 'rooms',
      kind: 'request',
      label: 'quero a minha metade',
      detail: 'O cofre mostra a chave do seu lugar, que ficou legível no aparelho.',
    },
    {
      from: 'rooms',
      to: 'roomstate',
      kind: 'read',
      label: 'ainda existe?',
      detail: 'Passou menos de 1 hora, então a metade está lá.',
      effect: { type: 'memory', key: 'share:{7Qm4…}:host', op: 'get', value: 'metade da chave' },
    },
    {
      from: 'rooms',
      to: 'yourvault',
      kind: 'response',
      label: 'metade + passe',
      detail: 'Voltam a metade da chave e um passe novo para o Mensageiro.',
      effect: {
        type: 'crypto',
        op: 'junta as duas metades',
        note: 'Abre o que estava trancado no aparelho e continua do ponto exato em que parou.',
      },
    },
    {
      from: 'yourvault',
      to: 'yourscreen',
      kind: 'crypto',
      label: 'conversa de volta',
      detail:
        'As mensagens reaparecem. Se a conversa estiver aberta em outra aba, só uma funciona de cada vez.',
    },
    {
      chapter: 'Passou de 1 hora',
      from: 'rooms',
      to: 'roomstate',
      kind: 'erase',
      label: 'a metade venceu',
      detail:
        'Sem você por 1 hora, a metade do servidor some. O que ficou no aparelho não abre mais, nem com alguém de posse dele.',
      effect: { type: 'erased', what: 'share:{7Qm4…}:host' },
    },
  ],
});
