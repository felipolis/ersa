<div align="center">

<img src="apps/chat/public/icon-192.png" alt="" width="96">

# Ersa

**Conversations that vanish like dew.**

You and one other person. No account, no history, nobody in the middle.<br>
End-to-end encrypted, with keys that also resist quantum computers.

[![license: MIT](https://img.shields.io/badge/license-MIT-14a8ff)](LICENSE)

**English** · [Português](README.pt-BR.md)

[How it works](#how-it-works) · [What it does](#what-it-does) · [Security](#the-rule-behind-it) · [Run it](#run-it-on-your-computer) · [Commands](#commands) · [Inside](#how-it-is-built)

<img src="docs/images/en/home.webp" alt="The home page: two drops of dew talking, and a button to start a conversation" width="900">

</div>

## Why

Some things should not stay written anywhere: an address, a password, a delicate talk. Ersa opens a
room for two, carries only sealed envelopes, and leaves nothing behind.

It is named after the Greek goddess of dew, which is gone before noon.

> [!WARNING]
> Ersa has no public address yet: it runs on your computer. And nobody outside the project has
> audited the vault. Until that happens, do not trust it with something that could hurt you.

## How it works

<table>
  <tr>
    <td align="center" valign="top" width="33%">
      <img src="packages/design/images/parcel.webp" alt="" width="123"><br>
      <b>1. You send a link</b><br>
      Through any app. It is for one person only, and works only once.
    </td>
    <td align="center" valign="top" width="33%">
      <img src="packages/design/images/whisper.webp" alt="" width="180"><br>
      <b>2. You say a code out loud</b><br>
      It is 6 digits, on a call or face to face. Whoever stole the link stops here.
    </td>
    <td align="center" valign="top" width="33%">
      <img src="packages/design/images/goodbye.webp" alt="" width="145"><br>
      <b>3. You talk, then it evaporates</b><br>
      In 24 hours everything is gone from both devices. Or right away, if either of you wants.
    </td>
  </tr>
</table>

## What it does

|                               |                                                                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 💧 **Two people, no account** | Send a link and say a 6-digit code on a call. The link works once, and three wrong codes destroy it.                             |
| 🔒 **Only two devices read**  | Keys are made on each device and never leave it. The server passes on envelopes that are all the same size.                      |
| ⚛️ **Post-quantum**           | X25519 and ML-KEM-768 together, over MLS. Somebody who records everything today cannot open it with a quantum computer tomorrow. |
| 📷 **Photos and files**       | Up to 100 MB, encrypted piece by piece and never stopping on a disk. The place of a photo is removed before it leaves.           |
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
[Rust](https://rustup.rs) and [Docker](https://www.docker.com) (running).

```sh
git clone https://github.com/felipolis/ersa.git
cd ersa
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

To turn everything off:

```sh
pnpm infra:down
```

## Commands

| Command                 | What it does                                               | Needs running       |
| ----------------------- | ---------------------------------------------------------- | ------------------- |
| `pnpm stack:up`         | Everything in Docker, already built                        | Docker              |
| `pnpm dev`              | Everything, reloading as you edit                          | Docker              |
| `pnpm infra:down`       | Turns everything off                                       |                     |
| `pnpm viewer`           | Shows the animated architecture on http://localhost:4820   |                     |
| `pnpm check`            | Style, types and quick tests, in Rust and TypeScript       |                     |
| `pnpm test:integration` | The real services, including attacks against them          | `dev` or `stack:up` |
| `pnpm test:e2e`         | Whole conversations, in Chromium and Firefox               | `dev` or `stack:up` |
| `pnpm test:extremes`    | Kills servers in the middle of a conversation; 100 MB file | `stack:up`          |
| `pnpm format`           | Tidies the style of the code                               |                     |
| `pnpm clean:all`        | Turns Ersa off and deletes everything it put on the disk   |                     |

Building fills the disk: the `target` folder of Rust alone passes 15 GB in two days.
`pnpm clean:all` deletes the builds, the installed dependencies, the test results and everything of
Ersa in Docker, the downloaded images included. It leaves the secrets of your computer, and what
other projects also use. Close your editor and `pnpm dev` first. To come back, run `pnpm install`;
the first time takes a while again.

## How it is built

The keys stay at the ends. In the middle, three small services in Rust, each with a single job:

```mermaid
---
config:
  look: classic
  layout: dagre
  flowchart:
    wrappingWidth: 260
---
flowchart TB
  accTitle: The architecture of Ersa
  accDescr: The two devices hold the keys. The server between them only carries what it cannot read.

  subgraph you["<b>Your device</b>"]
    yourScreen("<b>Screen</b><br/>React")
    yourVault("<b>🔑 Vault</b><br/>Rust in WebAssembly<br/>the keys stay here")
    yourScreen <--> yourVault
  end

  subgraph them["<b>The other device</b>"]
    theirScreen("<b>Screen</b><br/>React")
    theirVault("<b>🔑 Vault</b><br/>Rust in WebAssembly<br/>the keys stay here")
    theirScreen <--> theirVault
  end

  subgraph server["<b>Server: carries what it cannot read</b>"]
    gateway{{"<b>Gateway</b><br/>Envoy, the front door"}}
    rooms("<b>Rooms</b><br/>creates and destroys")
    relay("<b>Relay</b><br/>carries the envelopes")
    calls("<b>Calls</b><br/>lets a call in")
    redis[("<b>Redis</b><br/>in memory only, with a deadline")]
    turn("<b>coturn</b><br/>passes on voice and video")
    gateway --> rooms & relay & calls
    rooms & relay --> redis
    calls --> turn
  end

  you <-- "🔒 all sealed" --> server
  them <-- "🔒 all sealed" --> server

  classDef screen fill:#c3e9ff,stroke:#0b7cc6,color:#0c1a33
  classDef vault fill:#ffd60a,stroke:#dea400,color:#0c1a33
  classDef door fill:#0b7cc6,stroke:#0c1a33,color:#fff
  classDef service fill:#cff5dd,stroke:#23a157,color:#0c1a33
  classDef support fill:#e5dfff,stroke:#8f7fe0,color:#0c1a33
  classDef group fill:none,stroke:#0b7cc6
  class yourScreen,theirScreen screen
  class yourVault,theirVault vault
  class gateway door
  class rooms,relay,calls service
  class redis,turn support
  class you,them,server group
```

The drawing shows the path of a conversation. Left out of it are Caddy, which delivers the files of
the app, OpenBao, which keeps the secrets of the server, and Grafana, which only sees totals.

The folders:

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
  clean.ts          Deletes everything generated, for `pnpm clean:all`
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

## License

[MIT](LICENSE): use, copy and change it freely, keeping the copyright notice.
