import { defineFlow } from '../../nodes.ts';

export default defineFlow({
  id: 'quantum-recording',
  title: 'Gravar hoje para abrir daqui a 15 anos',
  domain: 'attacks',
  teaser: 'Por que se preocupar agora com um computador que ainda não existe?',
  summary:
    'Um espião com muito dinheiro grava a conversa trancada e espera. Quando tiver um computador quântico grande, tenta abrir. Num chat comum, abriria. No Ersa ele derruba a fechadura clássica e para na pós-quântica.',
  steps: [
    {
      chapter: 'Hoje: gravar tudo',
      from: 'yourvault',
      to: 'gateway',
      kind: 'sealed',
      label: 'envelope',
      detail: 'Você e a outra pessoa conversam normalmente.',
      after: [],
    },
    {
      from: 'gateway',
      to: 'attacker',
      kind: 'attack',
      label: 'cópia da rede',
      detail:
        'O espião copia tudo o que passa pelo cabo: a combinação da chave e cada envelope. Hoje ele não lê nada, então guarda num disco.',
      work: 700,
      effect: {
        type: 'blind',
        sees: 'gigabytes embaralhados',
        truth: 'A conversa inteira, trancada.',
      },
    },
    {
      chapter: 'No futuro: quebrar a clássica',
      from: 'attacker',
      to: 'gateway',
      kind: 'attack',
      label: 'quebra o X25519',
      detail:
        'Com um computador quântico grande, ele quebra a parte clássica. Num chat protegido só por ela, a história acabaria aqui.',
      work: 700,
      effect: {
        type: 'checks',
        checks: [
          'X25519: quebrado',
          'TLS: também é híbrido, resiste',
          'chave da conversa: ainda falta o ML-KEM',
        ],
      },
    },
    {
      chapter: 'Parar na pós-quântica',
      from: 'attacker',
      to: 'gateway',
      kind: 'attack',
      label: 'tenta o ML-KEM-768',
      detail:
        'A chave da conversa saiu da mistura das duas trocas, então quebrar uma não basta. Não se conhece ataque quântico eficiente contra o ML-KEM, e por isso o NIST o tornou padrão.',
      effect: {
        type: 'blind',
        sees: 'ainda embaralhado',
        truth: 'Falta metade da chave, e ela nunca passou pelo cabo.',
      },
    },
    {
      from: 'attacker',
      to: 'gateway',
      kind: 'attack',
      label: 'tenta a chave de 256 bits',
      detail:
        'Sobra tentar adivinhar a chave de cada mensagem. São 256 bits, e isso continua inviável até para um computador quântico.',
      effect: {
        type: 'checks',
        checks: [
          'se o ML-KEM falhar um dia, o X25519 ainda protege contra os computadores de hoje',
          'se os dois falharem, ainda falta o segredo do convite',
        ],
      },
    },
  ],
});
