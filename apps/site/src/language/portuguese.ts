export const portuguese = {
  locale: 'pt-BR',
  other: { label: 'English', href: '/en/' },
  title: 'Ersa: conversas que somem como orvalho',
  description:
    'Um chat para duas pessoas, sem conta e sem histórico, com criptografia pós-quântica de ponta a ponta.',
  start: 'Começar conversa',

  hero: {
    title: 'Conversas que somem como orvalho',
    lead: 'Um chat só para duas pessoas. Sem conta, sem histórico, e nem nós conseguimos ler.',
    more: 'Ver como funciona',
  },

  steps: {
    title: 'Três passos e pronto',
    items: {
      link: {
        title: 'Você manda um link',
        text: 'Por onde quiser. Ele serve para uma pessoa só, uma vez só.',
      },
      code: {
        title: 'Diz um código em voz alta',
        text: 'São 6 números, por ligação ou ao vivo. Se alguém roubar o link, para aqui.',
      },
      dew: {
        title: 'Conversa, e depois evapora',
        text: 'Em 24 horas tudo some dos dois aparelhos. Ou na hora, se um dos dois quiser.',
      },
    },
  },

  envelope: {
    title: 'Escreva algo. Veja o que o servidor recebe.',
    lead: 'Curta ou longa, a mensagem sai do aparelho em envelopes cifrados, todos do mesmo tamanho.',
    label: 'Sua mensagem',
    example: 'Chego às 8, te espero na praça',
    mine: 'O que você escreve',
    theirs: 'O que o servidor vê',
    size: '4.096 bytes, sempre',
    note: 'Esta demonstração cifra de verdade, aqui no seu navegador, com uma chave que nunca sai dele.',
  },

  protection: {
    title: 'Do que o Ersa é feito',
    items: {
      quantum: {
        title: 'Resiste a computador quântico',
        text: 'Quem gravar a conversa hoje não vai conseguir abrir daqui a vinte anos. A troca de chaves junta X25519 com ML-KEM-768, o padrão pós-quântico do NIST.',
      },
      keys: {
        title: 'Chaves que não param quietas',
        text: 'Mudam a cada 50 mensagens ou 10 minutos, pelo protocolo MLS.',
      },
      files: {
        title: 'Fotos e arquivos de até 100 MB',
        text: 'Passam cifrados, pedaço por pedaço, sem parar em disco nenhum. As fotos perdem o lugar e a data em que foram tiradas.',
      },
      calls: {
        title: 'Voz e vídeo também',
        text: 'Cifrados quadro a quadro. E a outra pessoa não descobre o seu endereço de internet.',
      },
    },
  },

  limits: {
    title: 'O que nem o Ersa consegue impedir',
    items: [
      'A outra pessoa pode fotografar a tela. Converse com quem você confia.',
      'Um aparelho com vírus mostra tudo a quem o controla, antes de qualquer cifra.',
      'O servidor sabe que dois endereços de internet conversaram. Não sabe quem são nem o que disseram.',
    ],
  },

  questions: {
    title: 'Perguntas que todo mundo faz',
    items: [
      {
        question: 'Preciso criar conta ou instalar algo?',
        answer:
          'Não. Abre no navegador do celular ou do computador, e o link é tudo que a outra pessoa precisa.',
      },
      {
        question: 'E se eu fechar a página sem querer?',
        answer:
          'Abra o Ersa de novo no mesmo aparelho e volte de onde parou. A conversa espera por você até uma hora.',
      },
      {
        question: 'E se alguém errar o código?',
        answer: 'São três tentativas. Depois disso o convite se destrói, e você cria outro.',
      },
      {
        question: 'Dá para ter mais de duas pessoas?',
        answer:
          'Não. Uma conversa tem dois lugares, e os dois ficam trancados assim que vocês entram.',
      },
      {
        question: 'Dá para recuperar uma conversa?',
        answer: 'Não, nem nós. As chaves só existem nos dois aparelhos, e somem junto com ela.',
      },
    ],
  },

  goodbye: {
    title: 'O sol já vai nascer',
    text: 'Diga o que precisa dizer. Amanhã não sobra nada.',
  },

  lost: {
    title: 'Aqui não tem nada',
    text: 'Se tinha, já evaporou.',
    home: 'Ir para o começo',
  },
};

export type Language = typeof portuguese;
