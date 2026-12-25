import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'open-invite',
  title: 'A outra pessoa abre o convite',
  domain: 'room',
  teaser: 'Como os dois combinam uma chave com o servidor olhando?',
  summary:
    'A outra pessoa abre o link, digita o código e ocupa o segundo lugar. Os dois aparelhos conferem o código entre si e combinam uma chave nova, híbrida: metade clássica, metade pós-quântica. O servidor leva as cartas dessa combinação e mesmo assim não descobre a chave.',
  steps: [
    {
      chapter: 'Tocar no link',
      from: 'channel',
      to: 'theirscreen',
      kind: 'request',
      label: 'link do convite',
      detail:
        'A outra pessoa toca no link que recebeu. O app abre e apaga o segredo da barra de endereço na mesma hora, para ele não ficar no histórico.',
      after: [],
    },
    {
      from: 'theirscreen',
      to: 'theirvault',
      kind: 'crypto',
      label: 'segredo do convite',
      detail:
        'O segredo vai direto para o cofre da outra pessoa, que chega ao mesmo nome de sala e à mesma prova que o seu aparelho calculou.',
      effect: {
        type: 'crypto',
        op: 'calcula sala e prova',
        note: 'Mesma conta, mesmo resultado: os dois aparelhos chegam à sala 7Qm4… sem trocar nada.',
      },
    },
    {
      chapter: 'Digitar o código',
      from: 'theirscreen',
      to: 'theirvault',
      kind: 'crypto',
      label: 'código + Entrar',
      detail:
        'A outra pessoa digita os 6 números que ouviu de você e toca em "Entrar". Só abrir o link não ocupa o lugar: alguns e-mails abrem links sozinhos.',
      payload: { codigo: '482 913' },
    },
    {
      chapter: 'Ocupar o segundo lugar',
      from: 'theirvault',
      to: 'gateway',
      kind: 'request',
      label: 'quero entrar',
      detail:
        'Vai o nome da sala com a prova de que a outra pessoa tem o link. O código não vai junto: o servidor nunca vê esses números.',
      payload: { sala: '7Qm4…', prova: '51c0…' },
    },
    {
      from: 'gateway',
      to: 'rooms',
      kind: 'request',
      label: 'quero entrar',
      detail: 'As Salas conferem o limite de tentativas e se a prova bate com a sala.',
    },
    {
      from: 'rooms',
      to: 'roomstate',
      kind: 'write',
      label: 'ocupa e fecha a porta',
      detail:
        'Conferir a prova, ocupar o lugar e fechar a porta acontecem de uma vez só. Mesmo que dois cheguem no mesmo instante, só um entra. Agora a conversa tem 24 horas.',
      effect: {
        type: 'memory',
        key: 'room:{7Qm4…}',
        op: 'set',
        value: 'lugares 2 de 2 · porta fechada · some em 24 h',
      },
    },
    {
      from: 'rooms',
      to: 'theirvault',
      kind: 'response',
      label: 'passe de 60 s',
      detail:
        'A outra pessoa recebe o passe do segundo lugar e abre a linha direta com o Mensageiro.',
    },
    {
      chapter: 'Conferir o código',
      from: 'theirvault',
      to: 'relay',
      kind: 'sealed',
      label: 'primeira metade da conta',
      detail:
        'Os cofres fazem uma conta a dois com o código (CPace). Esta é a parte da outra pessoa. Dela não dá para tirar os números.',
      effect: {
        type: 'blind',
        sees: 'um número embaralhado',
        truth: 'Metade de uma conta que só fecha com o mesmo código.',
      },
    },
    {
      from: 'relay',
      to: 'yourvault',
      kind: 'sealed',
      label: 'primeira metade da conta',
      detail: 'O seu cofre faz a parte dele com o código que sorteou.',
    },
    {
      from: 'yourvault',
      to: 'relay',
      kind: 'sealed',
      label: 'a sua metade',
      detail: 'A resposta só faz sentido para quem digitou o mesmo código.',
    },
    {
      from: 'relay',
      to: 'theirvault',
      kind: 'sealed',
      label: 'a sua metade',
      detail:
        'O cofre da outra pessoa termina a conta. Se o código for o mesmo, os dois chegam ao mesmo resultado, sem ninguém dizer qual é.',
    },
    {
      from: 'theirvault',
      to: 'relay',
      kind: 'sealed',
      label: 'cadeados + prova',
      detail:
        'Vão as chaves públicas novas, uma X25519 e uma ML-KEM-768, com um carimbo feito do segredo do convite e do código, e a prova do código.',
      payload: {
        cadeados: ['X25519', 'ML-KEM-768'],
        assinatura: 'ML-DSA-44',
        carimbo: 'segredo do convite + código',
      },
      effect: {
        type: 'blind',
        sees: 'cadeados abertos e um carimbo',
        truth: 'Trocar os cadeados não adianta: o carimbo não bate.',
      },
    },
    {
      from: 'relay',
      to: 'yourvault',
      kind: 'sealed',
      label: 'cadeados + prova',
      detail:
        'Confere: é quem ouviu o código de você. Se não conferisse, contaria um erro, e três erros queimam o convite.',
      work: 700,
      effect: {
        type: 'checks',
        checks: ['carimbo do convite: confere', 'código: confere', 'convite usado: não abre mais'],
      },
    },
    {
      id: 'welcome',
      chapter: 'Combinar a chave',
      from: 'yourvault',
      to: 'relay',
      kind: 'sealed',
      label: 'boas-vindas',
      detail:
        'O seu cofre cria a chave da conversa misturando X25519, ML-KEM-768, o segredo do convite e o código. Manda a carta trancada nos cadeados da outra pessoa.',
      effect: {
        type: 'blind',
        sees: 'bytes embaralhados',
        truth: 'É a carta que leva a outra pessoa até a chave da conversa.',
      },
    },
    {
      id: 'joined',
      from: 'relay',
      to: 'theirvault',
      kind: 'sealed',
      label: 'boas-vindas',
      detail:
        'A outra pessoa abre a carta e chega à mesma chave. A partir daqui, os dois estão na época 1 da conversa.',
      work: 600,
      effect: {
        type: 'crypto',
        op: 'chega à mesma chave',
        note: 'Época 1. As chaves usadas na combinação são apagadas dos dois aparelhos.',
      },
    },
    {
      chapter: 'Pronto para conversar',
      from: 'theirvault',
      to: 'theirscreen',
      kind: 'crypto',
      label: 'conversa aberta',
      detail: 'A tela mostra a conversa. Quem está do outro lado tinha o código.',
    },
    {
      from: 'yourvault',
      to: 'yourscreen',
      kind: 'crypto',
      label: 'conversa aberta',
      detail:
        'Na sua tela também. Se o código estivesse desligado, os dois veriam quatro figuras para comparar.',
      after: ['welcome', 'joined'],
    },
  ],
});
