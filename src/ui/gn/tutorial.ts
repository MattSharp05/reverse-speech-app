import type { GameId } from '../../platform/module';
import { h } from '../dom';
import { guestSvg, INK } from './cast';
import { drawn } from './core';

/**
 * How to play, in three drawn steps per game. Shown before a game that's new to the room: all
 * three across the TV, stacked on phones. Each picture is on a 200×130 grid.
 */

const PINK = '#ff5c7a';
const YELLOW = '#ffd84a';
const GREEN = '#8ff0c0';
const BLUE = '#7fc8ff';

const box = (x: number, y: number, w: number, hh: number, fill = '#fff', r = 9) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="${r}" fill="${fill}" stroke="${INK}" stroke-width="4"/>`;
const stroke = (d: string, color = INK, w = 4) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}"/>`;
const words = (x: number, y: number, s: string, size = 12, anchor = 'middle') =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" fill="${INK}">${s}</text>`;
/** Lines of writing. */
const scribble = (x: number, y: number, w: number, n = 2, color = INK) =>
  Array.from({ length: n }, (_, i) =>
    stroke(`M${x} ${y + i * 9}h${i === n - 1 ? w * 0.6 : w}`, color, 3.5),
  ).join('');
/** A phone (62×112) with something on its screen. */
const phone = (x: number, y: number, inside: string) =>
  `<g transform="translate(${x} ${y})">${box(0, 0, 62, 112, INK, 13)}<rect x="6" y="9" width="50" height="94" rx="6" fill="#fff"/>${inside}</g>`;
const guest = (n: number, color: string, x: number, y: number, size: number) =>
  guestSvg(n, color).replace('<svg ', `<svg x="${x}" y="${y}" width="${size}" height="${size * 1.24}" `);
const pencil = (x: number, y: number) =>
  `<g transform="translate(${x} ${y}) rotate(40)"><path d="M-5-34h10V0L0 10-5 0Z" fill="${YELLOW}" stroke="${INK}" stroke-width="3.5"/><path d="M-5-34h10v-7h-10Z" fill="${PINK}" stroke="${INK}" stroke-width="3.5"/></g>`;
const badge = (x: number, y: number, s: string, fill = GREEN) =>
  `<g class="gn-tut-pop"><rect x="${x - 21}" y="${y - 12}" width="42" height="24" rx="12" fill="${fill}" stroke="${INK}" stroke-width="3.5"/>${words(x, y + 5, s, 14)}</g>`;
const arrow = (x: number, y: number, w = 22) => stroke(`M${x} ${y}h${w}m-8-8 8 8-8 8`, INK, 5);
const tap = (x: number, y: number) =>
  `<g class="gn-tut-tap"><circle cx="${x}" cy="${y}" r="11" fill="${PINK}" fill-opacity=".45" stroke="${PINK}" stroke-width="3.5"/></g>`;
const wave = (x: number, y: number, flip = false) =>
  `<g transform="translate(${x} ${y})${flip ? ' scale(-1 1)' : ''}">${[8, 16, 28, 18, 10, 20, 6]
    .map((hh, i) => stroke(`M${i * 7 - 21} ${-hh / 2}v${hh}`, i < 3 ? PINK : INK, 4))
    .join('')}</g>`;
const snail = (x: number, y: number, s = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})">${stroke('M-22 12h40q8 0 8-10V-6M26-6l-5-8M26-6l5-8', INK, 4)}<circle cx="-4" cy="-3" r="15" fill="${BLUE}" stroke="${INK}" stroke-width="4"/>${stroke('M-4-3q5-5 7 1t-8 7-9-10', INK, 3)}</g>`;

interface Step {
  art: string;
  text: string;
}

const STEPS: Record<GameId, Step[]> = {
  quip: [
    {
      art:
        phone(
          69,
          9,
          `${box(11, 18, 40, 26, YELLOW, 6)}${scribble(18, 27, 26)}${box(11, 54, 40, 30, '#fff', 6)}${scribble(18, 65, 26, 2, PINK)}`,
        ) + pencil(148, 78),
      text: 'You get two silly prompts. Write the funniest answer you can.',
    },
    {
      art: `<g transform="rotate(-3 50 60)">${box(8, 32, 76, 62, '#fff0b3', 12)}${scribble(22, 54, 48, 3)}</g><g transform="rotate(3 150 60)">${box(116, 32, 76, 62, '#ffdceb', 12)}${scribble(130, 54, 48, 3)}</g>${badge(100, 64, 'VS', YELLOW)}`,
      text: 'Your answer goes head to head with another player’s.',
    },
    {
      art: `${box(48, 8, 104, 56, '#fff0b3', 12)}${scribble(66, 28, 68)}${guest(1, '#4fd07f', 40, 72, 40)}${guest(3, '#ffa04d', 82, 72, 40)}${guest(10, '#4db4ff', 124, 72, 40)}${badge(152, 14, '+100')}`,
      text: 'Everyone else votes for the funnier one. Votes are points.',
    },
  ],
  bluff: [
    {
      art: `${box(6, 26, 92, 56, YELLOW, 12)}${scribble(20, 44, 62, 1)}${stroke('M20 62h18', INK, 4)}<path d="M44 66h38" stroke="${PINK}" stroke-width="5" stroke-dasharray="6 5"/>${phone(124, 9, `${box(11, 38, 40, 30, '#fff', 6)}${words(31, 58, 'fib!', 14)}`)}`,
      text: 'A strange fact has a gap. Write a lie that sounds true.',
    },
    {
      art:
        [0, 1, 2]
          .map(
            (i) =>
              box(28, 10 + i * 38, 144, 30, i === 1 ? GREEN : ['#fff0b3', '', '#ffdceb'][i]) +
              scribble(44, 25 + i * 38, 90, 1),
          )
          .join('') + tap(148, 63),
      text: 'All the lies are mixed with the truth. Find the real answer.',
    },
    {
      art: `${guest(13, '#cf955f', 14, 28, 72)}${guest(12, '#ff8ac4', 112, 28, 72)}${badge(74, 18, 'TRUE')}${badge(
        148,
        18,
        'FOOLED',
        PINK,
      )
        .replace('width="42"', 'width="66"')
        .replace(`x="${148 - 21}"`, `x="${148 - 33}"`)}`,
      text: 'Score for the truth, and for everyone who falls for your lie.',
    },
  ],
  sketch: [
    {
      art:
        phone(
          69,
          9,
          `${words(31, 26, 'secret!', 11)}${box(10, 34, 42, 40, '#fff', 5)}${snail(29, 56, 0.6)}`,
        ) + pencil(142, 78),
      text: 'Draw your secret prompt. Don’t tell anyone what it is.',
    },
    {
      art: `${box(8, 22, 84, 76, '#fff', 10)}${snail(48, 62, 1.1)}${arrow(100, 60, 18)}${box(128, 14, 64, 28, '#fff0b3')}${words(160, 33, 'Fast food', 11)}${box(128, 50, 64, 28, '#ffdceb')}${words(160, 69, 'Monday', 11)}${box(128, 86, 64, 28, '#d9f7f2')}${words(160, 105, 'My ex', 11)}`,
      text: 'Everyone else writes a fake title for your drawing.',
    },
    {
      art: `${box(48, 12, 104, 30, '#fff0b3')}${scribble(64, 27, 70, 1)}${box(48, 50, 104, 30, GREEN)}${words(100, 70, 'The real one', 13)}${box(48, 88, 104, 30, '#ffdceb')}${scribble(64, 103, 70, 1)}${tap(150, 66)}`,
      text: 'Spot the real title. Fool people with yours to score.',
    },
  ],
  oddone: [
    {
      art: [16, 74, 132]
        .map(
          (x, i) =>
            box(x, 12, 52, 30, i === 1 ? PINK : '#fff') +
            words(x + 26, 33, i === 1 ? '???' : 'pizza', 14) +
            guest([4, 2, 16][i]!, ['#4fd07f', '#8093ff', '#ffa04d'][i]!, x + 2, 52, 50),
        )
        .join(''),
      text: 'Everyone gets the same secret word, except one player.',
    },
    {
      art: [
        ['cheesy', 14],
        ['round', 74],
        ['umm… nice', 134],
      ]
        .map(
          ([s, x], i) =>
            box(+x! - 8, 14, 60, 34, ['#fff0b3', '#d9f7f2', '#ffdceb'][i]) +
            words(+x! + 22, 35, String(s), 11) +
            stroke(`M${+x! + 16} 50l6 9 6-9`) +
            guest([4, 16, 2][i]!, ['#4fd07f', '#ffa04d', '#8093ff'][i]!, +x! - 2, 62, 46),
        )
        .join(''),
      text: 'Give a short clue. Too obvious, and the faker works it out!',
    },
    {
      art: `${guest(2, '#8093ff', 62, 34, 76)}<g class="gn-tut-tap"><circle cx="100" cy="70" r="46" fill="none" stroke="${PINK}" stroke-width="6"/>${stroke('M100 14v18M100 108v18M44 70h18M138 70h18', PINK, 6)}</g>`,
      text: 'Vote for the faker. If caught, they can still guess the word.',
    },
  ],
  hottakes: [
    {
      art: `${box(18, 14, 164, 62, YELLOW, 14)}${words(100, 40, 'Who’s most likely to', 15)}${words(100, 60, 'forget a birthday?', 15)}${stroke('M58 78l-8 16 24-15', INK, 4)}${guest(9, '#4db4ff', 104, 80, 38)}${guest(20, '#ff8ac4', 146, 80, 38)}`,
      text: 'A question comes up about someone in the room.',
    },
    {
      art:
        phone(
          69,
          9,
          [0, 1, 2]
            .map(
              (i) =>
                box(11, 16 + i * 28, 40, 23, i === 1 ? GREEN : '#fff', 6) +
                guest([0, 6, 11][i]!, ['#ff5c7a', '#2fd0b0', '#ffd43b'][i]!, 14, 17 + i * 28, 16) +
                stroke(`M34 ${28 + i * 28}h11`, INK, 3),
            )
            .join(''),
        ) + tap(124, 66),
      text: 'Secretly pick a player on your phone. You can pick yourself.',
    },
    {
      art: `${guest(6, '#2fd0b0', 62, 10, 76)}${guest(0, '#ff5c7a', 10, 70, 44)}${guest(11, '#ffd43b', 146, 70, 44)}${badge(32, 54, '+500')}${badge(168, 54, '+500')}`,
      text: 'You score when your pick is the one the group picks most.',
    },
  ],
  doodle: [
    {
      art: `${box(20, 34, 120, 52, '#fff0b3', 12)}${words(80, 57, 'A snail', 16)}${words(80, 76, 'who’s late', 16)}${pencil(158, 78)}`,
      text: 'Write something silly. It goes to the next player…',
    },
    {
      art: `${box(6, 40, 58, 40, '#fff0b3')}${words(35, 65, 'snail', 14)}${arrow(72, 60)}${box(104, 18, 88, 84, '#fff', 10)}${snail(146, 64, 1.2)}`,
      text: '…who draws it. The next one guesses the drawing, and so on.',
    },
    {
      art: `${box(6, 44, 46, 38, '#fff0b3')}${words(29, 67, 'snail', 12)}${arrow(54, 63, 14)}${box(74, 40, 50, 46, '#fff')}${snail(97, 65, 0.7)}${arrow(128, 63, 14)}${box(146, 44, 48, 38, '#ffdceb')}${words(170, 67, 'a sofa?', 12)}`,
      text: 'At the end, watch how it all went wrong. No points here.',
    },
  ],
  reverse: [
    {
      art:
        phone(
          30,
          9,
          `${words(31, 40, 'banana', 13)}<circle cx="31" cy="68" r="14" fill="${PINK}" stroke="${INK}" stroke-width="4"/>`,
        ) + wave(142, 64),
      text: 'Type a secret word and record yourself saying it. Quietly!',
    },
    {
      art: `${guest(5, '#ffa04d', 8, 24, 76)}${wave(140, 44, true)}${words(140, 86, '“ananab”', 17)}`,
      text: 'You get someone else’s word, backwards. Copy that sound.',
    },
    {
      art: `${wave(44, 62)}${arrow(76, 62)}${box(112, 38, 80, 48, GREEN, 12)}${words(152, 68, 'banana!', 17)}`,
      text: 'We flip your copy so it plays forwards. Guess the word!',
    },
  ],
};

const picture = (art: string) =>
  drawn(
    'gn-tut-art',
    `<svg viewBox="0 0 200 130" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">${art}</svg>`,
  );

/** Pictures that fill the whole frame step aside for the number in its corner. */
const inset = (art: string) => `<g transform="translate(20 16) scale(.88)">${art}</g>`;

/** The three steps, side by side or (on phones) stacked. */
export function tutorialSteps(game: GameId): HTMLElement {
  return h(
    'ol',
    { class: 'gn-tut', 'data-testid': 'tutorial' },
    STEPS[game].map((s, i) =>
      h(
        'li',
        { style: `--i:${i}` },
        h('span', { class: 'gn-tut-num' }, String(i + 1)),
        picture(game === 'oddone' && i < 2 ? inset(s.art) : s.art),
        h('p', {}, s.text),
      ),
    ),
  );
}
