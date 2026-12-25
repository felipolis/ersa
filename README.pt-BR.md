<div align="center">

<img src="apps/chat/public/icon-192.png" alt="" width="96">

# Ersa

**Conversas que somem como orvalho.**

Você e mais uma pessoa. Sem conta, sem histórico, sem ninguém no meio.<br>
Cifradas de ponta a ponta, com chaves que também resistem a computador quântico.

[English](README.md) · **Português**

<img src="docs/images/pt-BR/home.webp" alt="A página inicial: duas gotas de orvalho conversando e um botão para começar" width="900">

</div>

## Por que existe

Algumas coisas não deviam ficar escritas em lugar nenhum: um endereço, uma senha, uma conversa
delicada. O Ersa abre uma sala para dois, leva só envelopes fechados e não deixa nada para trás.

O nome vem da deusa grega do orvalho, que some antes do meio-dia.

> [!WARNING]
> O Ersa ainda não foi publicado, e ninguém de fora auditou o cofre. Até lá, não confie a ele algo
> que possa te prejudicar.

## O que ele faz

|                                |                                                                                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| 💧 **Duas pessoas, sem conta** | Mande um link e diga um código de 6 números por ligação. O link serve uma vez, e três códigos errados o destroem.           |
| 🔒 **Só dois aparelhos leem**  | As chaves nascem em cada aparelho e não saem dele. O servidor passa envelopes, todos do mesmo tamanho.                      |
| ⚛️ **Pós-quântico**            | X25519 e ML-KEM-768 juntos, sobre o MLS. Quem gravar tudo hoje não abre amanhã com um computador quântico.                  |
| 📷 **Fotos e arquivos**        | Até 100 MB, de um aparelho para o outro. O local onde a foto foi tirada é removido antes de sair.                           |
| 📞 **Voz e vídeo**             | Cifrados uma segunda vez por cima do WebRTC e sempre repassados: um lado não vê o endereço do outro.                        |
| 🌫️ **Evapora**                 | Um botão apaga os dois lados na hora. Sem ele, a conversa acaba sozinha em 24 horas, ou depois de uma hora sem um de vocês. |
| 🌍 **Português e inglês**      | Segue o seu navegador, assim como os temas de dia e de noite.                                                               |

<p align="center">
  <img src="docs/images/pt-BR/invite.webp" alt="O convite: um link com QR code e um código para dizer em voz alta" width="900">
</p>

<p align="center">
  <img src="docs/images/pt-BR/phone-home.webp" alt="A página inicial no celular, à noite" width="30%">
  &nbsp;
  <img src="docs/images/pt-BR/phone-chat.webp" alt="Uma conversa no celular, com foto e reação" width="30%">
  &nbsp;
  <img src="docs/images/pt-BR/phone-protection.webp" alt="O painel que explica como a conversa é protegida" width="30%">
</p>

## A regra por trás

**O servidor vai ser invadido um dia.** Quando isso acontecer, o invasor não pode achar mensagens,
chaves nem histórico. Toda escolha sai daí.

Do que o Ersa **não** protege:

- aparelho que já tem programa espião, ou alguém olhando a tela;
- a outra pessoa tirar uma foto da tela;
- quem dominar o servidor ver quando e quanto vocês conversam, e o endereço de vocês;
- um site trocado para entregar código espião a uma pessoa só. O [site-watch](tools/site-watch) nota
  uma troca feita para todos, não a de uma única visita.

O raciocínio inteiro, com as fontes, está em
[docs/architecture/overview.md](docs/architecture/overview.md).

## Rode no seu computador

Você precisa de [Node 26](https://nodejs.org), [pnpm](https://pnpm.io),
[Rust](https://rustup.rs) e [Docker](https://www.docker.com).

```sh
pnpm install
pnpm stack:up
```

A primeira vez demora: compila o cofre e os três serviços. Depois abra **http://localhost:4830** em
dois navegadores diferentes, ou numa janela normal e em outra anônima.

| Endereço               | O que tem lá                                                  |
| ---------------------- | ------------------------------------------------------------- |
| http://localhost:4830  | A conversa                                                    |
| https://localhost:4843 | A mesma coisa, pela entrada com TLS                           |
| http://localhost:4831  | A apresentação                                                |
| http://localhost:4835  | Painéis com totais: salas, conexões, envelopes. Nunca pessoas |

Para usar um celular na mesma rede, abra o endereço que o `pnpm stack:up` mostra. O certificado só
existe no seu computador, então o celular vai reclamar dele.

O `pnpm infra:down` desliga tudo.

## Como é feito

```
apps/
  chat/             A conversa: React e Vite, só arquivos estáticos
  site/             A apresentação: Astro, em endereço próprio
crates/
  vault/            Tudo o que toca em chave, compilado para WebAssembly
  protocol/         O que atravessa a rede (Protobuf)
  service-kit/      O que os três serviços dividem
services/
  rooms/            Cria e destrói salas, e assina os passes
  relay/            Leva os envelopes
  calls/            Libera a chamada no repassador de voz e vídeo
packages/           O design system e as regras de TypeScript
e2e/                O sistema inteiro: em navegadores de verdade e sob ataque
infra/local/        Redis, OpenBao, coturn, Envoy e Grafana
tools/
  build-vault/      Constrói o cofre, sempre com o mesmo resultado
  site-watch/       Confere se o site entrega o que foi publicado
  system-viewer/    A arquitetura, animada
```

Três regras sustentam tudo:

- As chaves vivem num lugar só, o cofre. A tela pede para fechar e abrir, e nunca vê uma chave.
- Nada é gravado em disco no servidor. O Redis guarda na memória, sempre com prazo.
- Cada serviço guarda um tipo de segredo, e a senha dele não alcança os outros.

Para ver tudo em movimento, rode `pnpm viewer` e abra **http://localhost:4820**: são 18 histórias, de
criar um convite a invadir o servidor.

<p align="center">
  <img src="docs/images/viewer.webp" alt="O visualizador animado: os dois aparelhos nos lados e o servidor no meio" width="900">
</p>

| Comando                 | O que faz                                                 |
| ----------------------- | --------------------------------------------------------- |
| `pnpm dev`              | Liga tudo, recarregando conforme você edita               |
| `pnpm check`            | Estilo, tipos e testes rápidos, em Rust e TypeScript      |
| `pnpm test:integration` | Os serviços de verdade, inclusive sob ataque              |
| `pnpm test:e2e`         | Conversas inteiras, em Chromium e Firefox                 |
| `pnpm test:extremes`    | Derruba servidores no meio da conversa; arquivo de 100 MB |
| `pnpm format`           | Arruma o estilo do código                                 |

Os testes `integration` e `e2e` precisam do `pnpm dev` ou do `pnpm stack:up` ligado; o `extremes`
precisa do `pnpm stack:up`.
