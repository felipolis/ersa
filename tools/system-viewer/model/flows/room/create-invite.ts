import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'create-invite',
  title: 'Você cria um convite',
  domain: 'room',
  teaser: 'Como nasce uma conversa que o servidor não consegue ler?',
  summary:
    'Você abre o site e toca em "Começar conversa". O seu aparelho sorteia um segredo que nunca é enviado ao servidor, reserva uma sala e monta o convite: um link e um código de 6 números. O servidor fica sabendo só que existe uma sala com um lugar ocupado.',
  steps: [
    {
      chapter: 'Abrir o site',
      from: 'yourscreen',
      to: 'site',
      kind: 'request',
      label: 'abre o Ersa',
      detail:
        'Você abre o endereço. Não há cadastro, login nem cookie: o site só entrega arquivos prontos.',
      after: [],
    },
    {
      from: 'site',
      to: 'yourscreen',
      kind: 'response',
      label: 'app + cofre',
      detail:
        'Voltam os mesmos arquivos que todo mundo recebe. Cada um tem uma impressão digital conhecida, e um vigia confere se o site entrega exatamente eles.',
      payload: { 'index.js': 'a página', 'ersa_vault.wasm': 'o cofre' },
      effect: {
        type: 'checks',
        checks: [
          'nenhum script de fora',
          'a página recusa código embutido',
          'sem cookie e sem rastreador',
        ],
      },
    },
    {
      chapter: 'Sortear o segredo',
      from: 'yourscreen',
      to: 'yourvault',
      kind: 'crypto',
      label: 'começar conversa',
      detail:
        'O cofre é um pedaço do app que roda separado da tela. Ele sorteia o segredo do convite e calcula, a partir dele, o nome da sala e a prova de entrada.',
      payload: {
        segredo: 'fica no aparelho',
        sala: 'calculada do segredo',
        prova: 'calculada do segredo',
      },
      effect: {
        type: 'crypto',
        op: 'sorteia 256 bits',
        note: 'Do segredo saem o nome da sala e a prova. O caminho de volta não existe: quem vê a sala não descobre o segredo.',
      },
    },
    {
      chapter: 'Frear os robôs',
      from: 'yourvault',
      to: 'rooms',
      kind: 'request',
      label: 'quero criar uma sala',
      detail: 'O cofre pede uma continha ao serviço de Salas.',
    },
    {
      from: 'rooms',
      to: 'yourvault',
      kind: 'response',
      label: 'resolva esta conta',
      detail:
        'A conta custa uma fração de segundo para uma pessoa e sai cara para um robô que queira milhares de salas. Não há imagem para clicar, e ninguém é identificado.',
      work: 600,
      effect: {
        type: 'crypto',
        op: 'resolve a conta',
        note: 'O aparelho testa números até achar um que sirva. A conta vale 2 minutos e só para esta sala.',
      },
    },
    {
      chapter: 'Reservar a sala',
      from: 'yourvault',
      to: 'gateway',
      kind: 'request',
      label: 'cria a sala',
      detail:
        'Sai o pedido com o nome da sala e a impressão digital da prova. O segredo não vai junto. O caminho já é protegido por TLS híbrido.',
      payload: {
        sala: '7Qm4…',
        provaHash: 'b19e…',
        metadeDaChave: 'para você poder voltar',
        conta: 'resolvida',
      },
      effect: {
        type: 'blind',
        sees: 'sala 7Qm4… e números embaralhados',
        truth: 'O segredo que abre tudo ficou no seu aparelho.',
      },
    },
    {
      from: 'gateway',
      to: 'rooms',
      kind: 'request',
      label: 'cria a sala',
      detail:
        'As Salas conferem a conta e o limite de 30 salas por hora. Para contar, o seu IP é embaralhado com um número que muda todo dia, e só esse resultado fica na memória.',
      effect: {
        type: 'checks',
        checks: ['conta: certa', 'limite por hora: dentro', 'IP: usado para contar, não guardado'],
      },
    },
    {
      id: 'reserve',
      from: 'rooms',
      to: 'roomstate',
      kind: 'write',
      label: 'sala com 2 lugares',
      detail:
        'A sala vai para a memória com prazo de 24 horas. Não há banco de dados em disco: passou o prazo, ela some sozinha.',
      effect: {
        type: 'memory',
        key: 'room:{7Qm4…}',
        op: 'set',
        value: 'lugares 1 de 2 · prova b19e… · some em 24 h',
      },
    },
    {
      from: 'rooms',
      to: 'keys',
      kind: 'request',
      label: 'assina um passe',
      detail:
        'A chave que assina passes nunca sai do cofre do servidor: as Salas mandam o texto e recebem só a assinatura.',
      after: ['reserve'],
    },
    {
      from: 'keys',
      to: 'rooms',
      kind: 'response',
      label: 'passe de 60 s',
      detail:
        'O passe diz "lugar de quem convidou, sala 7Qm4…". Vale 60 segundos e uma vez só, para conectar ao Mensageiro.',
    },
    {
      from: 'rooms',
      to: 'yourvault',
      kind: 'response',
      label: 'sala pronta',
      detail:
        'Você recebe o passe do seu lugar. O outro lugar fica esperando quem tiver o convite.',
    },
    {
      chapter: 'Entregar o convite',
      from: 'yourvault',
      to: 'yourscreen',
      kind: 'crypto',
      label: 'link + código',
      detail:
        'O segredo entra no link depois do sinal #, parte que o navegador nunca envia ao servidor. O cofre também sorteia um código de 6 números.',
      payload: { link: 'https://ersa.example/i#EXk29…', codigo: '482 913' },
      effect: {
        type: 'crypto',
        op: 'monta o link',
        note: 'Tudo depois do # fica no navegador. A sala não precisa ir no link: ela é calculada do segredo.',
      },
    },
    {
      from: 'yourscreen',
      to: 'channel',
      kind: 'request',
      label: 'manda o link',
      detail:
        'Você escolhe por onde mandar. O link vale para uma pessoa só: depois que ela entrar, ele não abre mais nada.',
    },
    {
      from: 'yourscreen',
      to: 'channel',
      kind: 'request',
      label: 'diz o código',
      detail:
        'O código vai por outro caminho, de preferência numa ligação. Quem roubar só o link não entra. Dá para desligar o código ao criar o convite.',
    },
  ],
});
