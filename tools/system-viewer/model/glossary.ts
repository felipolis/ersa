// Technical words that appear in the flows, explained in one plain sentence.
// The narration underlines them and shows the meaning on hover.
export interface Term {
  readonly term: string;
  readonly match: readonly string[];
  readonly plain: string;
}

export const glossary: readonly Term[] = [
  // ── keys ──
  {
    term: 'Chave pública',
    match: ['chaves públicas', 'chave pública'],
    plain:
      'Um cadeado aberto que você entrega a alguém: a pessoa tranca com ele, e só você tem como abrir.',
  },
  {
    term: 'Prova do código',
    match: ['prova do código'],
    plain:
      'Uma conta que mostra que os dois têm o mesmo código de 6 números sem revelar qual é. Quem errar não aprende nada.',
  },
  {
    term: 'Segredo do convite',
    match: ['segredo do convite'],
    plain:
      'Um número aleatório de 256 bits que vai dentro do link. Prova que quem chegou foi convidado.',
  },
  {
    term: 'Impressão digital',
    match: ['impressões digitais', 'impressão digital'],
    plain:
      'Um código curto calculado a partir de um conteúdo. Mudou uma vírgula do conteúdo, muda o código inteiro.',
  },
  {
    term: 'Envelope',
    match: ['envelopes', 'envelope'],
    plain: 'Uma mensagem trancada no aparelho. Quem carrega vê só bytes embaralhados.',
  },
  {
    term: 'Época',
    match: ['épocas', 'época'],
    plain:
      'Um período da conversa com as suas próprias chaves. Quando ela muda, nascem chaves novas, e as antigas somem logo depois.',
  },
  // ── algorithms ──
  {
    term: 'MLS',
    match: ['mls'],
    plain:
      'O padrão da internet para conversas cifradas (RFC 9420). Define como as chaves nascem, trocam e morrem.',
  },
  {
    term: 'OpenMLS',
    match: ['openmls'],
    plain:
      'A biblioteca aberta, em Rust, que implementa o padrão MLS. O Ersa usa ela em vez de inventar criptografia.',
  },
  {
    term: 'ML-KEM-768',
    match: ['ml-kem-768', 'ml-kem'],
    plain:
      'Forma de combinar uma chave que resiste a computador quântico. É padrão oficial do NIST.',
  },
  {
    term: 'X25519',
    match: ['x25519'],
    plain:
      'Forma clássica de combinar uma chave, testada há muitos anos. Um computador quântico grande a quebraria.',
  },
  {
    term: 'ML-DSA-44',
    match: ['ml-dsa-44', 'ml-dsa'],
    plain:
      'Assinatura digital que resiste a computador quântico. Prova que foi mesmo aquele aparelho que enviou.',
  },
  {
    term: 'Híbrido',
    match: ['híbrida', 'híbrido'],
    plain:
      'Duas fechaduras juntas, a clássica e a pós-quântica. Para abrir, seria preciso quebrar as duas.',
  },
  {
    term: 'Computador quântico',
    match: ['computador quântico', 'computadores quânticos'],
    plain:
      'Um tipo de computador que, quando for grande o bastante, quebra a criptografia clássica usada hoje.',
  },
  // ── server ──
  {
    term: 'Passe',
    match: ['passes', 'passe'],
    plain: 'Um crachá assinado que vale 60 segundos, para uma sala só e um serviço só.',
  },
  {
    term: 'TLS',
    match: ['tls'],
    plain:
      'O cadeado do navegador: protege o caminho até o servidor. No Ersa é só a camada de fora.',
  },
  {
    term: 'WebSocket',
    match: ['websocket'],
    plain:
      'Uma linha que fica aberta entre o app e o servidor, para as mensagens chegarem na hora.',
  },
  {
    term: 'Redis',
    match: ['redis'],
    plain:
      'A memória que os servidores dividem entre si. No Ersa tudo ali tem prazo para sumir, e nada é gravado em disco.',
  },
  {
    term: 'TURN',
    match: ['turn'],
    plain: 'Um repassador de chamadas: os dois falam com ele, e um não vê o endereço do outro.',
  },
  {
    term: 'SFrame',
    match: ['sframe'],
    plain:
      'Padrão que tranca cada quadro de voz e vídeo no aparelho, antes de a chamada sair (RFC 9605).',
  },
  // ── browser ──
  {
    term: 'WebAssembly',
    match: ['webassembly'],
    plain: 'Um jeito de rodar código em Rust dentro do navegador.',
  },
  {
    term: 'Web Worker',
    match: ['web worker'],
    plain: 'Uma área separada do navegador, longe da tela. O cofre de chaves roda ali.',
  },
];
