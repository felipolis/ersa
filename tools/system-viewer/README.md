# Ersa por dentro · sistema animado

An animated, guided tour of the Ersa architecture. You are on the left, the
other person on the right, and between them a server that only carries what it cannot read. Pick
an action (create an invite, send a photo, a break-in on the server…) and follow
every step, told as a short story in chapters. Nothing runs for real: the flows
are scenarios written from `docs/architecture/overview.md`.

```sh
pnpm install
pnpm viewer  # from the root: http://localhost:4820
pnpm check   # in this folder: type-checks and validates every flow
```

| Folder                   | What it holds                                                      |
| ------------------------ | ------------------------------------------------------------------ |
| `model/schema.ts`        | Types: piece, group, flow, step, effect                            |
| `model/nodes.ts`         | Every piece of Ersa and the lane it sits in                        |
| `model/roles.ts`         | One plain line per piece                                           |
| `model/glossary.ts`      | Technical words, each explained in one sentence                    |
| `model/flows/<domain>/`  | One file per flow; each `index.ts` lists them in reading order     |
| `scripts/check-flows.ts` | Checks that every story is connected, in order and fits the screen |
| `web/src/`               | The viewer: layout, scene, playback, panels and UI                 |

## Writing a flow

Copy `model/flows/chat/send-message.ts`. Each step goes `from` → `to` with a
`kind` (request, response, sealed, crypto, write, read, erase, attack), a short
`label`, a `detail` that says the plain idea first, and an optional `effect`.
Use `blind` whenever the server or a spy is involved: it shows what they see
beside what it really is. A step waits for the previous one; give
`after: ['id']` to wait for another. A new chapter may start with someone acting
on their own.
