# Ersa · arquitetura

Chat descartável entre duas pessoas, cifrado de ponta a ponta com criptografia
pós-quântica. Sem cadastro, sem histórico, sem banco em disco.

Status: **construído e rodando localmente** (2026-12-25). Não está publicado na
internet, e o cofre não passou por auditoria externa. Versão animada deste
documento: `pnpm viewer` (porta 4820).

## A regra que manda em tudo

O servidor vai ser invadido um dia. Quando isso acontecer, o invasor não pode
achar mensagens, chaves nem histórico. Toda escolha abaixo sai dessa regra.

## Peças

| Parte                | Escolha                                                  | Por quê                                                                                      |
| -------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Conversa             | React + Vite, arquivos estáticos                         | Poucos arquivos, iguais para todos, fáceis de conferir. Nenhuma página é montada no servidor |
| Apresentação         | Astro, em endereço separado                              | O marketing não divide origem com o chat                                                     |
| Cofre no aparelho    | Rust → WebAssembly, num Web Worker                       | Um lugar só com criptografia; a tela nunca recebe chave                                      |
| Back                 | 3 serviços em Rust (axum)                                | Separados por segredo que guardam, não por tamanho                                           |
| Tempo real           | WebSocket binário (Protobuf)                             | O conteúdo é opaco; GraphQL não teria o que tipar                                            |
| Memória              | Redis 8, 3 nós e 3 sentinelas, sem gravar em disco       | Tudo tem prazo e some sozinho                                                                |
| Arquivos             | Nenhum depósito: passam pelo `relay` em pedaços cifrados | O que não é guardado não pode ser roubado                                                    |
| Chamadas             | WebRTC + SFrame, sempre por coturn                       | Um não vê o IP do outro                                                                      |
| Entrada              | Envoy, TLS 1.3 com X25519MLKEM768                        | Primeira camada também híbrida                                                               |
| Freio contra robôs   | Prova de trabalho própria, conferida pelo `rooms`        | Sem terceiro, sem rastreio e sem imagem para clicar                                          |
| Segredos do servidor | OpenBao                                                  | Assina os passes; nunca guarda chave de conversa                                             |
| Métricas             | OpenTelemetry + Grafana                                  | Só totais; sem IP, sala ou pessoa                                                            |
| Monorepo             | Turborepo + pnpm + workspace do Cargo                    | Um comando constrói e testa tudo, na ordem certa                                             |

## Os três serviços

| Serviço | Faz                                               | Segredo que guarda                             | Se for invadido                                                          |
| ------- | ------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------ |
| `rooms` | Cria, fecha e destrói salas; emite passes de 60 s | Acesso à assinatura no OpenBao                 | Abre e fecha salas, lê metades de chave que sozinhas não abrem nada      |
| `relay` | Leva envelopes e pedaços de arquivo entre os dois | Nenhum (só a chave pública que confere passes) | Vê horários e volume. A senha dele no Redis não lê as metades das chaves |
| `calls` | Senha de 4 horas para o repassador de chamadas    | Segredo do coturn                              | Gasta banda; voz e vídeo continuam cifrados                              |

**O IP.** O gateway vê o endereço de quem conecta, porque precisa responder. O
`rooms` usa esse endereço para contar pedidos: embaralha com um número sorteado
que muda todo dia e guarda só o resultado. Limites por endereço: 30 salas por
hora, 60 entradas por hora e 120 outros pedidos por minuto. Nenhum serviço anota
o IP em registro.

**A prova de trabalho.** O aparelho resolve uma conta antes de criar a sala: achar
um número cujo SHA-256 comece com 18 zeros em binário. Leva uma fração de segundo
para uma pessoa e sai caro para milhares de salas. A conta vale 2 minutos e só para
aquela sala. O plano era usar o Cap; ficou mais simples e com menos peças fazer
a conta com o que o cofre já tinha.

## Para que serve o Redis

Não é banco de dados nem cache. É a memória que as cópias dos serviços dividem.

| O quê                                                                   | Quanto tempo fica                                    |
| ----------------------------------------------------------------------- | ---------------------------------------------------- |
| Sala: lugares ocupados e prova do convite                               | 24 h, contadas de novo quando a segunda pessoa entra |
| Metade da chave de cada aparelho                                        | até 1 h depois que a pessoa sai                      |
| Envelopes ainda não entregues, cifrados, no máximo 128 por pessoa       | até 10 min; saem assim que são entregues             |
| Contagem de pedidos por endereço embaralhado                            | até 1 h                                              |
| Aviso entre cópias do `relay`, quando cada pessoa está em uma (Pub/Sub) | não guarda                                           |

O padrão do Redis grava em disco, então a configuração desliga isso: `save ""`,
`appendonly no` e `repl-diskless-load swapdb` (sem este último, a réplica escreve
um arquivo temporário ao sincronizar). Cada serviço tem uma senha que só alcança
as chaves que ele usa.

**Se cair um nó,** os sentinelas escolhem outro e a conversa volta em segundos. A
cópia entre nós é assíncrona, então a última escrita pode se perder. Por isso a
palavra final sobre quem entrou é do cofre de quem convidou, que aceita uma pessoa
só. **Se os três caírem juntos,** as conversas terminam. Ninguém lê nada, mas é
preciso criar outro convite.

Os nós têm endereço fixo numa rede só deles. Com nomes, o sentinela travava
tentando descobrir o endereço do nó morto, e a troca demorava mais de 30 segundos.

Licença: desde a versão 8, o Redis pode ser usado sob AGPLv3. O Ersa usa o Redis
sem modificar o código dele.

## Convite

Sem login e sem conta: uma pessoa cria o convite, a outra entra com duas coisas.

1. **Link**, por qualquer aplicativo. Vale para uma pessoa e vence em 24 h.
2. **Código de 6 números**, por outro canal, de preferência por voz. Vem ligado e
   dá para desligar ao criar o convite. Três erros queimam o convite.

- Os dois cofres conferem o código entre si com o CPace, um PAKE. O servidor nunca
  vê o código, e quem copiar o tráfego não consegue adivinhá-lo fora do ar.
- Abrir o link não ocupa o lugar; só o botão "Entrar" ocupa. Verificadores de
  e-mail abrem links sozinhos e queimariam o convite.
- Com o código desligado, valem as 4 figuras: animais e objetos com nome, da lista
  do protocolo Matrix, que os dois comparam por ligação. O código vem ligado porque
  muita gente pula a conferência: num estudo da BYU, 14% completaram sem instrução
  e 79% com instrução.

## Quanto dura

| Situação                      | O que acontece                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| Ninguém abriu o convite       | Vence em 24 h. Quem convidou pode fechar a página e voltar                          |
| A segunda pessoa entrou       | A conversa dura até 24 h, com aviso na última hora                                  |
| A página recarregou ou dormiu | A conversa volta de onde parou, se for em até 1 hora                                |
| Alguém ficou 1 hora fora      | A conversa evapora                                                                  |
| Mensagem não entregue         | Sai do servidor em 10 min, fica no aparelho de quem mandou e é reenviada quando der |
| Alguém tocou em "Encerrar"    | Tudo é destruído na hora, nos dois aparelhos e no servidor                          |

**Como a conversa volta sem ficar guardada.** O cofre grava o estado, as mensagens
e os arquivos no aparelho, cifrados. A chave que abre isso é dividida: metade no
aparelho, metade no Redis, com prazo de 1 hora renovado enquanto a pessoa está
conectada. Nenhuma metade serve sozinha. O cofre grava antes de enviar, para nunca
reusar uma chave depois de uma recarga.

**Duas abas.** A mesma conversa só funciona em um lugar de cada vez. A aba nova
assume antes de ler o que está guardado, e a antiga perde o direito de gravar e de
enviar.

Não há notificação com a página fechada. No iPhone ela exige instalar o site na
tela de início, e o aviso passaria pelos servidores da Apple ou do Google.

## Criptografia

- **Protocolo:** MLS (RFC 9420) com OpenMLS 0.10.0, licença MIT.
- **Suíte:** `MLS_128_MLKEM768X25519_CHACHA20POLY1305_SHA384_MLDSA44`.
  Troca de chave híbrida e assinatura pós-quântica.
- **Convite:** segredo de 256 bits no `#` do link. Dele saem, por HKDF, o nome da
  sala, a prova de entrada, o carimbo dos cadeados e a PSK externa do MLS. O link
  **autentica**; ele não é a chave da conversa. A PSK é apagada assim que os dois
  se encontram.
- **Código:** `pake-cpace`, da 1Password, na revisão auditada pela Cure53 em 2022.
  O resultado entra no carimbo dos cadeados e na PSK, junto do segredo do link.
- **Troca de chave:** a cada 50 mensagens ou 10 minutos. Os dois se revezam, então
  duas trocas nunca se cruzam.
- **Envelope:** completado até 4.096 bytes. A assinatura ML-DSA-44 sozinha ocupa
  2.420 bytes, por isso não cabe em 1 KB. O que não cabe em um vai em vários:
  troca de chave (9.985 bytes) usa 3, a carta de boas-vindas (13.924) usa 4.
- **Três barreiras:** a chave mistura X25519, ML-KEM-768 e o segredo do convite.
  Um defeito em uma delas não abre a conversa para quem não tem as outras.
- **Arquivos:** AES-256-GCM em pedaços de 64 KB, com chave sorteada por arquivo e
  enviada dentro de um envelope. Fotos são redesenhadas antes, o que tira local,
  horário e modelo do aparelho.
- **Chamadas:** quem liga sorteia um segredo e manda dentro do convite cifrado da
  chamada. Dele saem quatro chaves, uma por pessoa e por tipo (voz e vídeo), usadas
  em SFrame (RFC 9605) por `RTCRtpScriptTransform`. O plano era tirar a chave do
  exportador do MLS; sorteada, ela não muda se a conversa trocar de época no meio
  da chamada.
- **Conferência:** 4 figuras calculadas do autenticador de época do MLS e de um
  número sorteado por cada lado. Quem convidou se compromete com o seu número
  (manda o hash) antes de ver o do outro. Sem isso, quem estivesse no meio poderia
  testar chaves até as figuras baterem; com isso, tem uma tentativa em 16 milhões
  (RFC 6189, 4.4.1.1).

## Arquivos

Nada é armazenado no servidor. O aparelho corta o arquivo em pedaços de 64 KB,
cifra cada um e manda pelo `relay`, que repassa e esquece. Só há 8 pedaços em
trânsito por vez (512 KB); os próximos saem quando os anteriores são confirmados.
Limite: 100 MB.

Consequência aceita: os dois precisam estar conectados durante o envio. Se um
cair, o envio pausa no aparelho de quem manda e continua de onde parou. Fotos de
até 10 MB chegam sozinhas; o resto espera um toque em "Baixar".

## Riscos

### 1. As cifras pós-quânticas do MLS ainda são rascunho

**Situação em 2026-12-24:** o rascunho está na versão 09, de 2026-12-23, e em
votação final no IETF, marcada para a reunião de 2027-01-07. A objeção aberta pede
um texto sobre impacto na operação; não aponta defeito na criptografia. O ML-KEM e
o ML-DSA em si já são padrões do NIST.

**Conclusão:** resolvido para o Ersa. Uma sala dura no máximo 24 h, então mudar de
versão não deixa conversa antiga para trás.

### 2. A auditoria do OpenMLS não cobriu a parte pós-quântica

**Situação:** o relatório da SRLabs cobre `openmls`, `traits` e
`basic_credential` até 2025-10-22. Diz que os módulos de criptografia ficaram
fora. Foram 8 achados, um deles grave; 6 corrigidos, 1 reconhecido e 1 aceito. A
`libcrux`, que faz as contas pós-quânticas, teve falhas publicadas em 2026; as
versões usadas já têm as correções.

**Conclusão:** risco reduzido, não zerado. O que o projeto faz:

- o segredo do convite é a terceira barreira, independente da parte nova;
- um teste permanente põe um cofre com a `libcrux` para conversar com outro que usa
  a RustCrypto. São dois códigos escritos por gente diferente, e um confere o outro;
- outro teste mede o que sobra no cofre depois de cada troca de chave. O OpenMLS tem
  uma correção (#2358) sobre chaves antigas que ficavam na memória, ainda fora das
  versões publicadas. No uso que o Ersa faz, nada se acumula;
- `cargo audit` aponta versão com falha conhecida. As exceções ficam em
  `.cargo/audit.toml`, cada uma com o motivo;
- falta a auditoria independente do cofre, antes de anunciar o Ersa como seguro.

Os vetores oficiais do NIST são rodados pelos autores das duas bibliotecas, e não
neste repositório.

### 3. O site pode entregar um código espião a uma pessoa só

**Situação:** nenhum navegador estável confere sozinho o código de um site. O
WAICT é um protótipo no Firefox Nightly. O WEBCAT é uma extensão em fase alfa,
sem suporte ao Chrome.

**O que o projeto faz:** o cofre é construído sem caminhos do computador dentro, e
duas construções dão o mesmo arquivo. O `tools/site-watch` calcula a impressão
digital de cada arquivo publicado e confere se o site entrega exatamente eles. A
página só aceita código do próprio endereço.

**Conclusão:** não tem solução completa só com site. O vigia pega uma troca feita
para todo mundo. Uma troca feita para uma pessoa só, uma vez, escaparia. O app
instalado e assinado resolveria, porque o código já está no aparelho.

## O que o Ersa não protege

- Aparelho com programa espião dentro, ou alguém olhando a tela.
- Foto de tela feita pelo outro lado.
- Horário e volume, para quem dominar o servidor. O IP também, no gateway.
- Encerramento: quem dominar o servidor pode derrubar uma conversa. Ler, não.
- Convite sem código, ou com o código mandado junto do link: quem ler a mensagem
  consegue entrar antes. Não impede, mas é percebido.
- Código espião entregue pelo site a uma pessoa só.

## O que foi testado

| O quê                                                                                     | Onde                                     |
| ----------------------------------------------------------------------------------------- | ---------------------------------------- |
| Cofre: encontro, código errado, mensagem alterada ou repetida, troca de chave, recarga    | `crates/vault`, 65 testes                |
| Ataques contra os serviços de verdade: segundo convidado, passe repetido, sala dos outros | `e2e/services`                           |
| Conversa inteira na tela, com arquivos, chamadas, recarga e acessibilidade                | `e2e/browser`, em Chromium e Firefox     |
| Morte de uma cópia do `relay`, da outra, do Redis principal e do gateway                  | `e2e/browser/extremes`: volta em 3 a 8 s |
| Arquivo de 100 MB inteiro, e 1 byte a mais recusado                                       | `e2e/browser/extremes`                   |

**Não testado:** celular de verdade, Safari num aparelho Apple e ataque de volume.
O motor do Safari passou na prova da criptografia, mas a versão dele que roda no
Windows não tem o recurso usado nas chamadas.

**Tamanho:** o cofre tem 2,3 MB, e 793 KB ao baixar.

| Tempo (Chromium, na prova de 2026-12-24) | Normal | CPU 6x mais lenta | CPU 20x mais lenta |
| ---------------------------------------- | ------ | ----------------- | ------------------ |
| Abrir a sala, primeira vez               | 22 ms  | 220 ms            | 3,0 s              |
| Trancar uma mensagem                     | 1 ms   | 7 ms              | 61 ms              |
| Trocar de chave, somando os dois lados   | 6 ms   | 42 ms             | 420 ms             |

## Pastas

```
ersa/
  apps/
    chat/            a conversa: React + Vite
    site/            a apresentação: Astro
  crates/
    vault/           tudo o que toca em chave, compilado para WebAssembly
    protocol/        os formatos que atravessam a rede (Protobuf)
    service-kit/     o que os três serviços dividem
  services/
    rooms/  relay/  calls/
  packages/
    design/          cores, letras, botões e ilustrações
    tsconfig/        regras de TypeScript
  e2e/
    browser/         a tela, em navegadores de verdade
    services/        os serviços, inclusive sob ataque
  infra/
    local/           Docker Compose, Envoy, Redis, coturn, OpenBao e Grafana
  tools/
    build-vault/     compila e empacota o cofre
    site-watch/      confere se o site entrega o que foi publicado
    system-viewer/   esta arquitetura, animada
    clean.ts         apaga tudo o que foi gerado no disco
  docs/
```

O Turborepo comanda as duas linguagens. O pnpm cuida das dependências em TypeScript
e o Cargo, das em Rust. Cada pacote em Rust que a tela ou o `pnpm dev` usam leva um
`package.json` curto, só com os comandos que chamam o Cargo. O `apps/chat` declara
que depende do `crates/vault`, então o cofre é sempre construído antes da tela.

O Turborepo também sabe ler o Cargo direto, sem esses arquivos, mas a documentação
dele chama isso de experimental e pede para não usar onde estabilidade importa.

## Decisões tomadas

- Esta stack substitui a que foi combinada antes (Next, NestJS, GraphQL, MongoDB).
- Redis, e não Valkey.
- Convite por link, sem login, com código falado de 6 números ligado por padrão.
- Duração: até 24 h depois que a segunda pessoa entra, com aviso perto do fim.
- Ausência: 1 hora, com a chave do aparelho dividida entre ele e o servidor.
- Só web. O app instalado fica para depois; até lá, o risco 3 continua aberto.
- Interface em português e inglês.

## App instalado (depois)

Reaproveitaria quase tudo: mesmos serviços, mesmo cofre e mesma tela, empacotados
com o Tauri. O código ficaria no aparelho e só mudaria com atualização assinada. O
Tauri não permite desligar essa assinatura.

- **Cuidado novo:** um app tem mais acesso ao computador que um site. A tela só
  pode chamar o que for liberado na configuração do Tauri, e nada além disso.
- **Linux:** o Tauri usa o WebKitGTK, que vem sem WebRTC (opção experimental,
  desligada por padrão). Chamadas não funcionariam ali.
- **Custos:** conta de desenvolvedor da Apple, US$ 99 por ano, e certificado para
  Windows. Mesmo assinado, o Windows pode mostrar aviso até o app ganhar reputação.

## Antes de publicar na internet

- Escolher onde hospedar e pôr `LIMIT_SCALE=1`.
- Auditoria independente do cofre.
- Proteção contra ataque de volume e custo do repassador de chamadas.
- Assinar as impressões digitais num registro público (Sigstore) e rodar o vigia
  fora dos servidores do Ersa.
- Termos de uso e canal de denúncia.
- Conferir se o nome está livre como marca e como domínio.
- Se virar empresa: o Marco Civil (art. 15) pede guarda de registros de acesso por
  6 meses a provedores com fins econômicos. Consultar um advogado antes.

## Fontes

| Afirmação                                                     | Fonte                                                           |
| ------------------------------------------------------------- | --------------------------------------------------------------- |
| Rascunho 09 e votação                                         | datatracker.ietf.org/doc/draft-ietf-mls-pq-ciphersuites         |
| Escopo e achados da auditoria                                 | blog.openmls.tech/SRL-OpenMLS_security_assurance_assessment.pdf |
| Falhas da libcrux e do hpke-rs em 2026                        | rustsec.org                                                     |
| Correção #2358                                                | CHANGELOG do OpenMLS, seção "Unreleased"                        |
| CPace auditado pela Cure53                                    | github.com/1Password/cpace                                      |
| CPace, rascunho 21                                            | datatracker.ietf.org/doc/draft-irtf-cfrg-cpace                  |
| Lista de figuras                                              | spec.matrix.org, método SAS emoji                               |
| WAICT e WEBCAT                                                | waict.dev e github.com/freedomofpress/webcat                    |
| Licença e gravação em disco do Redis                          | LICENSE.txt e redis.conf do Redis 8.12.2                        |
| Cópia assíncrona entre nós do Redis                           | redis.io, Replication                                           |
| Assinatura das atualizações, Apple e Windows                  | v2.tauri.app (updater, sign/macos, sign/windows)                |
| WebRTC desligado no Linux                                     | OptionsGTK.cmake do WebKit                                      |
| Turborepo com outras linguagens; Rust nativo é experimental   | turborepo.dev/docs/guides (multi-language, tools/rust)          |
| Uma tentativa só para falsificar a conferência                | RFC 6189, seção 4.4.1.1                                         |
| Conferência feita por 14% e 79% das pessoas                   | zappala.byu.edu/pubs/alice-soups-2017.pdf                       |
| Convite de uso único sem conta, no SimpleX                    | simplex.chat/blog (2025-07-03)                                  |
| Verificador de e-mail abre links                              | learn.microsoft.com, Safe Links                                 |
| Páginas ocultas são congeladas ou descartadas                 | developer.chrome.com, Page Lifecycle API                        |
| Conexão cai no Safari em segundo plano                        | bugs.webkit.org 308073                                          |
| Notificação no iPhone só para site instalado                  | webkit.org/blog/13878                                           |
| `RTCRtpScriptTransform`: Chrome 141, Firefox 117, Safari 15.4 | MDN browser-compat-data                                         |
