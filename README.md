<div align="center">

<img src="apps/chat/public/icon-192.png" alt="" width="96">

# Ersa

**Conversations that vanish like dew.**

You and one other person. No account, no history, nobody in the middle.<br>
End-to-end encrypted, with keys that also resist quantum computers.

**English** · [Português](README.pt-BR.md)

<img src="docs/images/en/home.webp" alt="The home page: two drops of dew talking, and a button to start a conversation" width="900">

</div>

## Why

Some things should not stay written anywhere: an address, a password, a delicate talk. Ersa opens a
room for two, carries only sealed envelopes, and leaves nothing behind.

It is named after the Greek goddess of dew, which is gone before noon.

> [!WARNING]
> Ersa is not published yet, and nobody outside the project has audited the vault. Until that
> happens, do not trust it with something that could hurt you.

## What it does

|                               |                                                                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 💧 **Two people, no account** | Send a link and say a 6-digit code on a call. The link works once, and three wrong codes destroy it.                             |
| 🔒 **Only two devices read**  | Keys are made on each device and never leave it. The server passes on envelopes that are all the same size.                      |
| ⚛️ **Post-quantum**           | X25519 and ML-KEM-768 together, over MLS. Somebody who records everything today cannot open it with a quantum computer tomorrow. |
| 📷 **Photos and files**       | Up to 100 MB, straight from one device to the other. The place where a photo was taken is removed before it leaves.              |
| 📞 **Voice and video**        | Encrypted a second time on top of WebRTC, and always relayed: neither side sees the address of the other.                        |
| 🌫️ **It evaporates**          | One button erases both sides at once. Otherwise it ends by itself in 24 hours, or after an hour without one of you.              |
| 🌍 **English and Portuguese** | It follows your browser, and so do the day and night themes.                                                                     |

<p align="center">
  <img src="docs/images/en/invite.webp" alt="The invite: a link with its QR code, and a code to say out loud" width="900">
</p>

<p align="center">
  <img src="docs/images/en/phone-home.webp" alt="The home page on a phone, at night" width="30%">
  &nbsp;
  <img src="docs/images/en/phone-chat.webp" alt="A conversation on a phone, with a photo and a reaction" width="30%">
  &nbsp;
  <img src="docs/images/en/phone-protection.webp" alt="The panel that explains how the conversation is protected" width="30%">
</p>

## The rule behind it

**The server will be broken into some day.** When that happens, the intruder must not find messages,
keys or history. Every choice comes from there.

What Ersa does **not** protect you from:

- a device that already has spyware, or somebody looking at the screen;
- the other person taking a picture of it;
- somebody who controls the server seeing when you talk and how much, and your address;
- a site changed to deliver spying code to one person only. [site-watch](tools/site-watch) notices a
  change made for everybody, not one made for a single visit.

The whole reasoning, with sources, is in
[docs/architecture/overview.md](docs/architecture/overview.md) (in Portuguese).

## Run it on your computer

You need [Node 26](https://nodejs.org), [pnpm](https://pnpm.io),
[Rust](https://rustup.rs) and [Docker](https://www.docker.com).

```sh
pnpm install
pnpm stack:up
```

The first time takes a while: it compiles the vault and the three services. Then open
**http://localhost:4830** in two different browsers, or in a normal and a private window.

| Address                | What is there                                                    |
| ---------------------- | ---------------------------------------------------------------- |
| http://localhost:4830  | The conversation                                                 |
| https://localhost:4843 | The same, through the gateway with TLS                           |
| http://localhost:4831  | The presentation                                                 |
| http://localhost:4835  | Panels with totals: rooms, connections, envelopes. Never people. |

To use a phone on the same network, open the address that `pnpm stack:up` prints. The certificate
only exists on your computer, so the phone will complain about it.

`pnpm infra:down` turns everything off.

## How it is built

```
apps/
  chat/             The conversation: React and Vite, only static files
  site/             The presentation: Astro, on an address of its own
crates/
  vault/            Everything that touches a key, compiled to WebAssembly
  protocol/         What crosses the network (Protobuf)
  service-kit/      What the three services share
services/
  rooms/            Creates and destroys rooms, and signs the passes
  relay/            Carries the envelopes
  calls/            Lets a call into the relay of voice and video
packages/           The design system and the TypeScript rules
e2e/                The whole system: in real browsers, and under attack
infra/local/        Redis, OpenBao, coturn, Envoy and Grafana
tools/
  build-vault/      Builds the vault, always with the same result
  site-watch/       Checks that the site delivers what was published
  system-viewer/    The architecture, animated
```

Three rules hold it up:

- Keys live in one place, the vault. The screen asks it to seal and open, and never sees one.
- Nothing is written to disk on the server. Redis keeps it in memory, always with a deadline.
- Each service holds one kind of secret, and its password does not reach the others.

To see it moving, run `pnpm viewer` and open **http://localhost:4820**: 18 stories, from creating an
invite to breaking into the server (in Portuguese).

<p align="center">
  <img src="docs/images/viewer.webp" alt="The animated viewer: the two devices at the sides and the server in the middle" width="900">
</p>

| Command                 | What it does                                               |
| ----------------------- | ---------------------------------------------------------- |
| `pnpm dev`              | Everything, reloading as you edit                          |
| `pnpm check`            | Style, types and quick tests, in Rust and TypeScript       |
| `pnpm test:integration` | The real services, including attacks against them          |
| `pnpm test:e2e`         | Whole conversations, in Chromium and Firefox               |
| `pnpm test:extremes`    | Kills servers in the middle of a conversation; 100 MB file |
| `pnpm format`           | Tidies the style of the code                               |

The `integration` and `e2e` tests need `pnpm dev` or `pnpm stack:up` running; `extremes` needs
`pnpm stack:up`.
