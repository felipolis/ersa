import type { ClosedReason, HangUp } from '@ersa/vault';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export const portuguese = {
  locale: 'pt-BR',
  tagline: 'Conversas que somem como orvalho',

  home: {
    lead: 'Só você e mais uma pessoa. Sem conta, sem histórico e sem ninguém no meio.',
    start: 'Começar conversa',
    codeTitle: 'Proteger com código falado',
    codeOn: 'A outra pessoa só entra com 6 números que você diz por ligação ou ao vivo.',
    codeOff: 'Entra quem abrir o link. Depois vocês conferem 4 figuras por ligação.',
    openTitle: 'Conversas abertas neste aparelho',
    startedAt: (time: string) => `Começou às ${time}`,
    open: 'Voltar',
    how: 'Como funciona',
  },

  invite: {
    title: 'Convide a outra pessoa',
    linkTitle: 'Mande o link',
    linkHint: 'Por qualquer aplicativo. Ele serve uma vez só.',
    copy: 'Copiar link',
    copied: 'Link copiado',
    share: 'Compartilhar',
    shareTitle: 'Converse comigo no Ersa',
    qr: 'Código QR do convite',
    codeTitle: 'Diga o código',
    codeHint: 'Por ligação ou ao vivo. Nunca escreva junto com o link.',
    noCode: 'Sem código falado',
    noCodeHint: 'Quando a pessoa entrar, comparem 4 figuras por ligação.',
    waiting: 'Esperando a outra pessoa',
    waitingHint: 'O convite vale 24 horas. Pode fechar esta página e voltar depois.',
    arrived: 'Alguém abriu o link. Conferindo…',
    wrong: (left: number) =>
      `Erraram o código. ${left === 1 ? 'Resta' : 'Restam'} ${plural(left, 'tentativa', 'tentativas')} antes de o convite se destruir.`,
    cancel: 'Cancelar convite',
    preparing: 'Preparando a conversa…',
  },

  enter: {
    title: 'Alguém quer conversar com você',
    lead: 'É uma conversa só entre duas pessoas, que some em 24 horas.',
    codeTitle: 'Qual é o código?',
    codeHint: 'Peça os 6 números para quem mandou o link, por ligação ou ao vivo.',
    codeLabel: 'Código de 6 números',
    enter: 'Entrar',
    checking: 'Conferindo o código…',
    entering: 'Entrando…',
    wrong: (left: number) =>
      `Não é esse. ${left === 1 ? 'Resta' : 'Restam'} ${plural(left, 'tentativa', 'tentativas')}.`,
    absent: 'Quem convidou está com a página fechada. Você entra assim que a pessoa voltar.',
  },

  words: {
    title: 'Confiram as figuras',
    lead: 'Ligue para a outra pessoa e comparem na mesma ordem. Se forem iguais, não há ninguém no meio.',
    same: 'São iguais',
    different: 'São diferentes',
    remind: 'Falta conferir as figuras',
    remindAction: 'Conferir',
    confirmed: 'Figuras conferidas',
  },

  chat: {
    other: 'Outra pessoa',
    here: 'aqui agora',
    away: 'saiu, mas pode voltar',
    typing: 'escrevendo…',
    offline: 'Sem conexão. Tentando de novo…',
    connecting: 'Conectando…',
    write: 'Escreva uma mensagem',
    message: 'Mensagem',
    send: 'Enviar',
    attach: 'Enviar foto ou arquivo',
    emoji: 'Escolher emoji',
    emptyTitle: 'Agora é só entre vocês',
    emptyLead: 'O que for escrito aqui some dos dois aparelhos.',
    voiceCall: 'Ligar por voz',
    videoCall: 'Ligar por vídeo',
    cannotCall: 'Este navegador não consegue fazer ligações cifradas',
    absentCall: 'Dá para ligar quando a outra pessoa estiver aqui',
    details: 'Proteção da conversa',
    gap: 'Uma mensagem se perdeu no caminho.',
    drop: 'Solte aqui para enviar',
    tooLarge: 'O limite por arquivo é 100 MB.',
    empty: 'Este arquivo está vazio.',
    newMessages: (count: number) => plural(count, 'mensagem nova', 'mensagens novas'),
    toBottom: 'Ir para o fim',
    react: 'Reagir',
    receipts: {
      waiting: 'Esperando conexão',
      sent: 'Enviada',
      delivered: 'Entregue',
      seen: 'Vista',
    },
    lastsUntil: (left: string) => `A conversa some em ${left}`,
    warning: (left: string) => `Esta conversa some em ${left}. Guarde agora o que precisar.`,
  },

  file: {
    preparing: 'Preparando…',
    waiting: 'Esperando o download',
    download: 'Baixar',
    sending: 'Enviando',
    receiving: 'Recebendo',
    save: 'Salvar',
    saved: 'Entregue',
    cancel: 'Cancelar',
    cancelled: 'Cancelado',
    broken: 'Não foi possível abrir',
    photo: 'Foto',
    view: 'Ver foto',
    close: 'Fechar',
  },

  call: {
    voice: 'Ligação de voz',
    video: 'Ligação de vídeo',
    calling: 'Chamando…',
    connecting: 'Conectando…',
    reconnecting: 'Reconectando…',
    accept: 'Atender',
    decline: 'Recusar',
    hangUp: 'Desligar',
    microphoneOn: 'Ligar microfone',
    microphoneOff: 'Desligar microfone',
    cameraOn: 'Ligar câmera',
    cameraOff: 'Desligar câmera',
    turn: 'Trocar de câmera',
    shrink: 'Voltar para a conversa',
    grow: 'Abrir a ligação',
    theyMuted: 'A outra pessoa está sem microfone',
    noMicrophone: 'O navegador não liberou o microfone',
    noCamera: 'O navegador não liberou a câmera',
    outcomes: {
      ended: '',
      declined: 'Recusada',
      unanswered: 'Sem resposta',
      busy: 'Ocupado',
      failed: 'A conexão falhou',
    } satisfies Record<HangUp, string>,
  },

  details: {
    title: 'Como esta conversa é protegida',
    items: {
      readers: {
        title: 'Só dois aparelhos leem',
        text: 'Cada mensagem é cifrada aqui e aberta lá. O servidor só passa envelopes fechados, todos do mesmo tamanho.',
      },
      quantum: {
        title: 'Resiste a computador quântico',
        text: 'A troca de chaves junta X25519 com ML-KEM-768, o padrão pós-quântico do NIST.',
      },
      rotation: {
        title: 'As chaves mudam sozinhas',
        text: 'A cada 50 mensagens ou 10 minutos. Uma chave roubada não abre o que já passou e logo deixa de servir.',
      },
      nothing: {
        title: 'Nada fica guardado',
        text: 'Em 24 horas tudo é apagado. Se uma das pessoas sumir por 1 hora, também.',
      },
    },
    code: 'Vocês se confirmaram com o código falado.',
    limit: 'O que ninguém consegue impedir: a outra pessoa tirar uma foto da tela.',
    end: 'Encerrar conversa',
  },

  end: {
    title: 'Encerrar a conversa?',
    text: 'Tudo some agora, nos dois aparelhos. Não dá para desfazer.',
    confirm: 'Encerrar e apagar',
    keep: 'Continuar',
  },

  closed: {
    again: 'Começar outra conversa',
    byMe: { title: 'Evaporou', text: 'A conversa foi apagada dos dois aparelhos.' },
    reasons: {
      ended: {
        title: 'A outra pessoa encerrou',
        text: 'A conversa foi apagada dos dois aparelhos.',
      },
      burned: {
        title: 'O convite se destruiu',
        text: 'Erraram o código três vezes. Para tentar de novo, crie outro convite.',
      },
      absent: {
        title: 'A conversa evaporou',
        text: 'Uma das pessoas ficou uma hora fora. Quando isso acontece, tudo é apagado.',
      },
      expired: {
        title: 'O dia acabou',
        text: 'Uma conversa dura no máximo 24 horas. Esta já foi apagada.',
      },
      mismatch: {
        title: 'Conversa interrompida',
        text: 'A conferência não bateu, então pode haver alguém no meio. Nada mais foi enviado. Criem outra conversa e mandem o link por outro caminho.',
      },
      taken: {
        title: 'Este convite já foi usado',
        text: 'Cada link serve para uma pessoa só. Se não foi você quem entrou, avise quem convidou.',
      },
      gone: {
        title: 'Este convite não existe mais',
        text: 'Ele venceu ou foi cancelado. Peça outro link.',
      },
      'too-many': {
        title: 'Calma, foram muitas tentativas',
        text: 'Espere alguns minutos e tente de novo.',
      },
    } satisfies Record<ClosedReason, { title: string; text: string }>,
  },

  trouble: {
    home: 'Ir para o começo',
    retry: 'Tentar de novo',
    broken: {
      title: 'Este link está incompleto',
      text: 'Peça para a pessoa copiar e mandar o link inteiro de novo.',
    },
    elsewhere: {
      title: 'A conversa está aberta em outra aba',
      text: 'Por segurança, ela só funciona em um lugar de cada vez.',
      action: 'Usar aqui',
    },
    replaced: {
      title: 'A conversa foi aberta em outro lugar',
      text: 'Por segurança, ela só funciona em um lugar de cada vez.',
      action: 'Usar aqui',
    },
    missing: {
      title: 'Esta conversa já evaporou',
      text: 'Não sobrou nada dela neste aparelho.',
    },
    unreachable: {
      title: 'Não deu para chegar ao servidor',
      text: 'Confira sua internet. A conversa continua guardada neste aparelho por até uma hora.',
    },
    failed: {
      title: 'Algo deu errado por aqui',
      text: 'Recarregar costuma resolver. Nenhuma mensagem sai do aparelho sem estar cifrada.',
      action: 'Recarregar',
    },
    unsupported: {
      title: 'Este navegador é antigo demais',
      text: 'Atualize o navegador ou use uma versão recente do Chrome, Edge, Firefox ou Safari.',
    },
  },

  settings: {
    language: 'Mudar para inglês',
    toNight: 'Usar o tema da noite',
    toDay: 'Usar o tema do dia',
    mute: 'Desligar sons',
    unmute: 'Ligar sons',
  },
};

export type Language = typeof portuguese;
