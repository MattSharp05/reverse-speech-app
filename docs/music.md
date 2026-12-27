# Music: what plays when, and why

Every game has two tracks of its own. The engine is `src/ui/gn/music.ts`; track credits are in
[CREDITS.md](../CREDITS.md).

| Moment                                      | Track           | What changes                                                                                      |
| ------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------- |
| Lobby, picking a game                       | `lobby`         | Loops                                                                                             |
| Writing, drawing, recording, picking a name | `<game>-answer` | Steady, instrumental, 98–128 BPM                                                                  |
| Voting, spotting the truth, playbacks       | `<game>-vote`   | Livelier (115–165 BPM); keeps going, dipped, under the result                                     |
| Last 10 s (last 5 s of a vote)              | `urgent`        | Cuts in over 0.15 s at 160 BPM, a tick per second. From 5 s: two ticks per second, a semitone up  |
| Time's up                                   | `timeup`        | Music stops on a gong, ~1 s of near-silence, then the reveal sting. Skipped if everyone was done  |
| Reveal / drum-roll moments                  | stings          | Music dips under them                                                                             |
| Scoreboards and results                     | `scores`        | `winner` fanfare first                                                                            |
| Paused                                      | same track      | At 30% volume, no hurry-up                                                                        |
| Reverse                                     | same as above   | Kept low under the voices. Phones-only rooms: silent, since the host's phone is also a microphone |

Phases crossfade over 0.8 s. The host makes the sound: the TV, or the host's phone when there's no TV.

## Sources behind this

1. **Winifred Phillips, "The Timed Challenge"** (Game Developer): "The shorter the allowed time,
   the faster the music", escalating in stages down to rapid beeps in the last 10 seconds. →
   Our two-stage hurry-up.
   <https://www.gamedeveloper.com/audio/video-game-music-composers-the-timed-challenge-pt-2->
2. **Jackbox Party Pack soundtracks**: Quiplash and Fibbage have separate lobby, write and
   vote/choose cues; Drawful has draw, write and choose. → A track per phase, per game.
   <https://jackboxgames.bandcamp.com/album/the-jackbox-party-pack-1-soundtrack>
3. **Wang & Lieberoth 2016, "The effect of points and audio… in Kahoot!"**: "The audio simply
   produced more energy in the room"; without it the class was quiet but concentrated. → No dead
   air, but an easy mute. <https://folk.idi.ntnu.no/alfw/publications/ECGBL2016-Effect_of_points_and_audio_in_Kahoot.pdf>
4. **Jackbox audio team, Party Pack 10**: audio should be "accessible while not taking attention
   away from the gameplay". → Music sits under the game.
   <https://www.jackboxgames.com/blog/behind-the-scenes-of-pp10-audio>
5. **Thompson, Schellenberg & Letnic 2012**: reading suffered only when music was both fast and
   loud (n = 25). → The hurry-up gets faster, not louder.
   <https://sites.utm.utoronto.ca/sites/sites.utm.utoronto.ca.glenn_website/files/download/ThompsonEtAl2012.pdf>
6. **Souza & Leal Barbosa 2023**: lyrics hurt memory and reading; instrumental lo-fi didn't
   measurably. → No vocals. <https://pmc.ncbi.nlm.nih.gov/articles/PMC10162369/>
7. **"The Musical Box: Ryu x Mario"** (Game Developer): Mario's hurry-up cuts to a separate fast
   version rather than ramping the tempo. → `urgent` is its own track.
   <https://www.gamedeveloper.com/audio/the-musical-box-15-ryu-x-mario>
8. **Chris Wilson, "A tale of two clocks"** (web.dev): schedule sound on the audio clock, not
   from timers. → How the ticks are scheduled. <https://web.dev/articles/audio-scheduling>

No source found documents Kahoot's own countdown music, so the exact tempos and fade times here
are our choices, not theirs. Faster music raises tension; nothing found shows it helps people
answer better.

## Making sure it's heard

- iPhones allow sound only from the end of a touch (`touchend`, `click`), not `pointerdown`, so
  `app.ts` listens for all of them and the host's first tap on the home page starts the audio.
- iPhones mute page audio when the ring switch is off unless the page declares itself a player
  (`navigator.audioSession.type = 'playback'`). Reverse stays on `auto`: it needs the microphone.
- If the browser still blocks the sound (a reloaded TV page), a large "Turn the sound on" button shows.

## Never two at once

"Play again" used to start the new music under the old: the winner's fanfare is 25 seconds long and
nothing could stop it. One object (`music`) now owns every sound:

- At most one looping track, and the sting on top of it. The track is silent for as long as the
  sting really lasts. Only the time's-up gong may run into the sting after it.
- Every change of phase, game or screen calls `newMoment()`: stings still playing fade out in 0.3 s,
  and ones still loading are dropped when they arrive.
- The old track starts fading before the new one has loaded.
- Nothing starts while the browser has the audio clock stopped; it would all sound together later.
- One tab of a browser has the music: opening a second room silences the first.

`window.__music.sounding()` lists what's audible; `tests/e2e/party.spec.ts` checks it.

Sources:

1. **Phaser, Audio concepts**: keep the sound you started and stop it when the scene changes.
   <https://phaser.io/oss/docs/phaser/concepts/audio>
2. **MDN, AudioBufferSourceNode**: a source plays once and is stopped only through its own
   reference. <https://developer.mozilla.org/en-US/docs/Web/API/AudioBufferSourceNode>
3. **MDN, Web Audio best practices**: check the context's state, and ramp gains rather than jump.
   <https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices>
4. **W3C, Web Audio 1.1**: how scheduled gain changes and stops behave.
   <https://www.w3.org/TR/webaudio-1.1/>
5. **web.dev, Developing game audio**: crossfade between tracks with a gain node each.
   <https://web.dev/articles/webaudio-games>
6. **Chrome, Autoplay policy**: a context made before a tap stays suspended.
   <https://developer.chrome.com/blog/autoplay>
