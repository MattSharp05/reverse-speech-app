# Game Night (reverse-speech-app)

Jackbox-style party games: one TV/laptop hosts, phones are controllers. Seven games: Reverse
(party version of Esrever), Quip Battle, Bluff It, Sketch It, Odd One Out, Hot Takes, Telephone
Doodle (drawings travel packed: `games/doodle/pack.ts`). Phones-only mode (`?phones=CODE`): one
phone runs `HostRoom` and plays through `net/bridge.ts`; phones show the TV view (`.gn-mini`
stage) when there's nothing to do. Classic two-player Esrever stays at
`?mode=classic`. Static site on Vercel; online uses Supabase Realtime Broadcast (no database).

## Stack

TypeScript (strict) · Vite · plain DOM/CSS (Game Night: Lilita One + Nunito, light; classic:
Fredoka) · Web Audio + MediaRecorder · WebCrypto · Supabase Realtime · `uqr` · pnpm · Vitest ·
Playwright · ESLint + Prettier.

## Commands

`pnpm dev` · `pnpm build` / `pnpm preview` · `pnpm lint` · `pnpm typecheck` · `pnpm test` ·
`pnpm test:e2e` · `pnpm check` (all) · `node scripts/import-content.mjs <dir>` (rebuild packs)

## Structure

- `src/platform/` pure: `room.ts` (`RoomState`, `reduceRoom`: join/kick/look/controller/select/
  settings/start/ready/pause/skip/lobby/tick; a game new to the room shows its tutorial first; same object when an action doesn't apply), `module.ts` (`GameModule`:
  init/act/advance/view/privateView/scores/done), `scores.ts`, `rng.ts`, `text.ts` (answer matching),
  `look.ts` (a player's character, colour, background; unique per room).
- `src/games/<id>/rules.ts` pure rules per game (+ tests); `registry.ts` lists them.
  `view` is public (TV + phones), `privateView` is one player's secrets; neither reveals an
  answer before its reveal phase. Untrusted input: validate everything in `act`.
  `botAction` returns a bot's move (the TV runs bots, `host.ts` `runBots`; stock lines in `games/bots.ts`).
- `src/content/` `schema.ts`, `library.ts` (load packs on the TV, custom packs, recent history),
  `deal.ts` (always deal through it: never repeats what the room has seen; a game's `used` lists
  the ids shown so far), `packs/*.json` (generated; sources in CREDITS.md and `content/original/`).
- `src/net/` `host.ts` (TV: authority, timers, sealed per-player slots, persists to
  localStorage), `player.ts` (phone: identity per tab in sessionStorage, sealed actions resent
  until acked; the `controller` phone also gets `slot.control` and may send `control` actions),
  `crypto.ts`, `gnProtocol.ts`, `channel.ts` (Supabase or BroadcastChannel with
  `?net=local`). Classic: `room.ts`, `protocol.ts`.
- `src/ui/gn/` Game Night UI: `app.ts` (home, TV lobby/game/results, phone screens; re-render
  by key), `games/*.ts` (each game's TV + phone screens), `core.ts` (timers, drafts, avatars),
  `sound.ts` (synth cues), `music.ts` (soundtrack; two tracks per game, see `docs/music.md`),
  `qr.ts`, `cast.ts` (all drawn characters and icons: 24 guests; Dubs the host and his
  moods; keep them deadpan, not cute), `tutorial.ts` (three drawn steps per game), `fit.ts` (shrinks
  a TV screen until it fits), `gn.css` (layout), `show.css` (the look: a
  colour world per game, stickers, stage), `dubs.css`. Classic UI: `src/ui/app.ts`, `screens.ts`, `widgets.ts`.
- `src/game/`, `src/audio/` classic Esrever rules and audio (reused by Reverse).

## Conventions

- Rules change → unit test next to the rules. New screen flow → cover it in `tests/e2e/`.
- The TV never scrolls: size everything on it in `em` (not px) so `fit.ts` can shrink it;
  `tests/e2e/fit.spec.ts` checks every phase with ten players.
- Anything a player can type or draw goes in when time runs out (`answerBox`, `autoSubmit`).
- Music: only `music.ts` starts tracks and stings; `newMoment()` ends the last moment's.
- E2E never needs Supabase: `?net=local` with pages of one context (`tests/e2e/gamenight.ts`).
- iPhones run Safari: never size an `<svg>` with `height: 100%` inside an `aspect-ratio` box (it
  overflows there but not in Chrome); pin it with `position: absolute` or use `height: auto`.
- Supabase URL/key come only from `VITE_SUPABASE_*` env vars; never commit keys.
- Content: only import sources whose license allows it; record them in CREDITS.md.
