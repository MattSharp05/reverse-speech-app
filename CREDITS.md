# Content credits and source inventory

Game Night's prompts and questions come from the sources below. The packs are built by
`node scripts/import-content.mjs <sources dir>` into `src/content/packs/*.json`; every item
keeps a `source` (and the pack its `license`). Inspected 2026-11-19.

This is a hobby project played among friends. Some sources are share-alike or non-commercial:
keep the game non-commercial, keep this file with the code, and keep derived packs under the
same terms.

## Imported

| Source                                                                                                | Content                                                                                     | License                                          | Found                                                                       | Imported             | Notes                                                                                                                                                                                              |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Game Night originals (`content/original/`)                                                            | Quip prompts, Sketch scenes, Sketch situations, Odd One Out word pairs, Hot Takes questions | This project                                     | 209 quip, 166 scenes, 40 situations, 99 word pairs, 100 Hot Takes questions | all                  | Written for Game Night. Telephone Doodle's suggestions come from the Sketch It prompts                                                                                                             |
| [Rumpus](https://github.com/rodwilco/rumpus) (`games/quiplash.js`, `games/data/fibbage-questions.js`) | Quiplash prompts, Fibbage-style facts                                                       | AGPL-3.0 (data files say so)                     | 14 prompts, 36 facts                                                        | 13 prompts, 28 facts | 8 facts dropped as wrong or unverifiable (e.g. "Venus is the only planet that spins clockwise": Uranus does too). House decoys for the kept facts are ours (`content/original/rumpus-decoys.json`) |
| [Quiplibre](https://github.com/hyperdriveguy/quiplibre) (`prompts.json`)                              | Quiplash prompts                                                                            | AGPL-3.0 per LICENSE.txt (package.json says MIT) | 75                                                                          | 75                   |                                                                                                                                                                                                    |
| [Digual Games](https://github.com/argosautomation/digual-games) (`server.js` fallback prompts)        | Quiplash prompts                                                                            | "MIT" in the README; no LICENSE file             | 94                                                                          | 93                   | Kids/teens/mixed/derby are family; "adults" are 18+                                                                                                                                                |
| [JSON Against Humanity](https://github.com/crhallberg/json-against-humanity)                          | Cards Against Humanity black cards (official packs, pick 1)                                 | CC BY-NC-SA 4.0                                  | 859                                                                         | 838                  | Cards Against Humanity LLC. Non-commercial, share-alike. All 18+                                                                                                                                   |
| [Open Trivia Database](https://opentdb.com) (API)                                                     | Multiple-choice trivia, with wrong answers used as house decoys                             | CC BY-SA 4.0                                     | ~4,500 multiple-choice questions                                            | 3,677                | Dropped questions that only work as multiple choice ("Which of these…", "not", "following") and long answers                                                                                       |
| [Quick, Draw! dataset](https://github.com/googlecreativelab/quickdraw-dataset) (`categories.txt`)     | Drawing subjects                                                                            | CC BY 4.0, © Google                              | 345                                                                         | 337                  | Combined with our situations: "A cactus at the dentist"                                                                                                                                            |
| [game-words](https://github.com/nick-aschenbach/game-words) (pictionary idioms)                       | Idioms to draw                                                                              | MIT, © 2014 Nick Aschenbach                      | 210 idioms (1,252 pictionary words)                                         | 210                  | Only the idioms                                                                                                                                                                                    |

Built-in totals: 1,228 Quip Battle prompts (343 family-friendly), 3,705 Bluff It questions,
713 Sketch It prompts.

## Not imported

| Source                                                                                                                                | Why                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Sucker Punchline](https://suckerpunchline.tv/prompts)                                                                                | No license; the site claims the prompts as its own. All rights reserved                                                                             |
| [Jackbox community episodes](https://support.jackboxgames.com/hc/en-us/articles/15794763590167-Using-custom-or-user-created-episodes) | Episodes live inside Jackbox games; no public pack with a reuse license found                                                                       |
| [fibbage-questions](https://github.com/joebandenburg/fibbage-questions)                                                               | Jackbox's game text, no license. `scripts/fibbage-to-pack.mjs` turns it into a private custom pack you load on your own TV; it isn't committed here |
| [OpenTriviaQA](https://github.com/uberspot/OpenTriviaQA)                                                                              | CC BY-SA, but the questions were "gathered" from unnamed sources                                                                                    |
| [We Suck at Drawing](https://github.com/codewithkyle/We-Suck-at-Drawing)                                                              | Most prompts are Cards Against Humanity cards (already imported from the source)                                                                    |
| fakeage, question-game-websocket, word-pictionary-list                                                                                | No license, copyleft and tiny, or a third-party list                                                                                                |

## Custom packs

The TV's lobby has **Content packs**: load a JSON pack (`{ "quip": [...], "bluff": [...],
"sketch": [...] }`, see `src/content/library.ts`) or a CSV (`game,text,answer,decoys,category,maturity`).
Custom packs are kept in that browser only.

## Music and sound (`public/music/`, played by the host)

What plays when, and why: [docs/music.md](docs/music.md). Kevin MacLeod's tracks are licensed under
Creative Commons: By Attribution 4.0 (<http://creativecommons.org/licenses/by/4.0/>) and need this
credit (also shown on the home page's Credits). We changed them: re-encoded, and the game tracks are
trimmed to a loop and volume-adjusted.

| File                  | Track                                                                                                                 | Credit / license                           |
| --------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `lobby.mp3`           | "Monkeys Spinning Monkeys"                                                                                            | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `quip-answer.mp3`     | ["Onion Capers"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1800023)                             | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `quip-vote.mp3`       | ["Mischief Maker"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1700009)                           | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `bluff-answer.mp3`    | ["Deadly Roulette"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1600033)                          | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `bluff-vote.mp3`      | ["Spy Groove"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100372)                               | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `sketch-answer.mp3`   | ["Cheery Monday"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1700065)                            | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `sketch-vote.mp3`     | ["Vivacity"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400052)                                 | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `oddone-answer.mp3`   | ["Secrets of the Schoolyard"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1500013)                | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `oddone-vote.mp3`     | ["Scheming Weasel (slower version)"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100084)         | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `hottakes-answer.mp3` | ["Funkorama"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100474)                                | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `hottakes-vote.mp3`   | ["Your Call"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1500010)                                | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `doodle-answer.mp3`   | ["Pixel Peeker Polka - slower"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100832)              | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `doodle-vote.mp3`     | ["DarxieLand"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1600059)                               | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `reverse-answer.mp3`  | ["Android Sock Hop"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1700060)                         | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `reverse-vote.mp3`    | ["Blobby Samba"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1200058)                             | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `scores.mp3`          | ["Disco con Tutti"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1200091)                          | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `urgent.mp3`          | ["Professor Umlaut"](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1600020)                         | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `reveal.mp3`          | "Der Kleber Sting"                                                                                                    | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `winner.mp3`          | "Heroic Reception"                                                                                                    | Kevin MacLeod (incompetech.com), CC BY 4.0 |
| `timeup.mp3`          | "Gong.wav" by DiArchangeli ([freesound.org/s/127265](https://freesound.org/people/DiArchangeli/sounds/127265/))       | CC0                                        |
| `drumroll.mp3`        | "Drum Roll, Please!" by HoBoTrails ([freesound.org/s/424927](https://freesound.org/people/HoBoTrails/sounds/424927/)) | CC0                                        |

Not used: Pixabay and Mixkit (their terms forbid redistributing the files, which a public repo
does), FreePD (closed), Uppbeat (per-user account and credit codes).

## Code

QR codes: [`uqr`](https://github.com/unjs/uqr) (MIT). The QR drawing and room-code alphabet
come from MattSharp05/kart-racer.
