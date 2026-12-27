/**
 * Game Night's drawn characters, as SVG strings: the party guests players pick from, and
 * Dubs, the cassette who hosts. Flat colour, heavy ink outlines, unimpressed expressions.
 */

import type { GameId } from '../../platform/module';

export const INK = '#2a1a4a';

const line = (d: string, w = 5, stroke = INK) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}"/>`;
const shape = (d: string, fill: string, w = 5) =>
  `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${w}"/>`;
const fill = (d: string, color = INK) => `<path d="${d}" fill="${color}"/>`;

/** Heavy-lidded eyes; `look` moves the pupils sideways. */
const eyes = (look = 0, y = 49) =>
  [37, 63]
    .map(
      (x) =>
        `<path d="M${x - 9} ${y}h18q-1 9-9 9t-9-9z" fill="#fff"/><circle cx="${x + look}" cy="${y + 3.6}" r="3.9" fill="${INK}"/>` +
        line(`M${x - 10} ${y}h20`, 4.5),
    )
    .join('');
const nose = line('M51 50l-5 13h7', 3.5);
const HEAD = 'M24 42C24 14 76 14 76 42L74 65C72 82 60 91 50 91S28 82 26 65Z';

interface Guest {
  /** Drawn behind the head (long hair, buns). */
  back?: string;
  face: string;
  /** What they're wearing. */
  top: string;
}

const BLONDE = '#ffd76b';
const AUBURN = '#b8482a';
const BROWN = '#74432c';
const SILVER = '#d9d3e6';
const LIPS = '#d81e4a';
const lips = (color = LIPS, y = 74) => fill(`M41 ${y}q5-4 9-1 4-3 9 1-3 7-9 7t-9-7Z`, color);
const dot = (x: number, y: number, r: number, color: string, w = 3.5) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="${INK}" stroke-width="${w}"/>`;
const lashes = line('M27 47l-6-4M73 47l6-4', 3.5);

/** In this order everywhere: `WOMEN` in platform/look.ts goes by index. */
const GUESTS: Guest[] = [
  // Shades and a quiff.
  {
    face:
      shape('M22 40C16 12 38 4 62 6c16 1 22 12 16 34-6-14-20-16-34-14-10 1-18 4-22 14Z', INK) +
      fill('M25 44h50l-3 13q-2 5-9 5-8 0-11-12h-4q-3 12-11 12-7 0-9-5Z') +
      line('M32 49l5 6M59 49l5 6', 3, '#fff') +
      line('M42 75q10 3 18-4', 4.5),
    top: '#fff',
  },
  // A sharp bob and a bold lip.
  {
    back: shape('M18 76V40C18 0 82 0 82 40v36H66V50H34v26Z', INK),
    face:
      fill('M24 42C24 12 76 12 76 42Q50 34 24 42Z') +
      eyes(3) +
      nose +
      fill('M40 73q5-4 10-1 5-3 10 1-4 8-10 8t-10-8Z', '#d81e4a'),
    top: '#ff5c7a',
  },
  // Flat cap and a serious moustache.
  {
    face:
      eyes(-3, 50) +
      line('M27 42l19 2M73 42l-19 2', 5) +
      fill('M50 65c-6-4-19-1-22 10 8 3 17 1 22-4 5 5 14 7 22 4-3-11-16-14-22-10Z') +
      shape('M20 36C22 10 46 6 64 10c12 3 18 14 18 24-20-6-42-5-62 2Z', '#fff') +
      shape('M20 36q30-9 62-2-8 9-34 7-22-1-28-5Z', INK),
    top: '#8b7bff',
  },
  // Beanie and a full beard.
  {
    face:
      fill('M25 54l5 4q20 8 40 0l5-4-2 14c-3 18-15 26-23 26s-20-8-23-26Z') +
      line('M43 73q7-3 14 0', 5, '#fff') +
      eyes(0, 47) +
      shape('M22 38C20 8 80 8 78 38Z', '#ff8a5c') +
      shape('M19 30h62v12H19Z', '#fff'),
    top: '#fff',
  },
  // Top bun, round specs.
  {
    back: `<circle cx="50" cy="6" r="12" fill="${INK}"/>`,
    face:
      fill('M23 44C22 10 78 10 77 44 72 30 62 26 50 26S28 30 23 44Z') +
      eyes(2, 50) +
      `<circle cx="37" cy="52" r="13" fill="none" stroke="${INK}" stroke-width="4"/><circle cx="63" cy="52" r="13" fill="none" stroke="${INK}" stroke-width="4"/>` +
      line('M44 77h13', 4.5),
    top: '#ffd84a',
  },
  // Headphones and one raised eyebrow.
  {
    face:
      fill('M24 40C26 12 74 12 76 40 66 28 34 28 24 40Z') +
      eyes(3, 50) +
      nose +
      line('M28 43h17M55 38q9-5 18 0', 4.5) +
      line('M42 77q9 2 15-4', 4.5) +
      line('M20 50C14 2 86 2 80 50', 6) +
      shape('M13 44h12v22H13ZM75 44h12v22H75Z', '#ff5c7a', 4.5),
    top: INK,
  },
  // Long curtains of hair, not listening.
  {
    back: shape('M16 98C10 60 14 4 50 4s40 56 34 94Z', INK),
    face:
      fill('M24 58C22 14 40 12 50 15 60 12 78 14 76 58 70 44 58 34 50 22 42 34 30 44 24 58Z') +
      eyes(-3, 52) +
      nose +
      line('M43 77q7-3 14 0', 4.5),
    top: '#5fe0d2',
  },
  // Mohawk and an earring.
  {
    back: shape('M36 28C30 4 40-8 50-10 62-8 70 4 64 28Z', '#ff5c7a'),
    face:
      eyes(0, 50) +
      nose +
      line('M27 41l18 4M73 41l-18 4', 5) +
      line('M41 77q10-5 18 0', 4.5) +
      `<circle cx="77" cy="68" r="4.5" fill="#ffd84a" stroke="${INK}" stroke-width="3.5"/>`,
    top: INK,
  },
  // Beehive and cat-eye glasses.
  {
    back:
      shape('M22 48C12 24 26-10 50-10S88 24 78 48Z', INK) +
      line('M31 14q19-9 38 0M28 24q22-9 44 0', 3, '#8d7bb5'),
    face:
      fill('M24 44C26 20 74 20 76 44 62 30 38 30 24 44Z') +
      eyes(2, 51) +
      line('M20 42l9 5h16v8q-2 8-9 8t-9-9ZM80 42l-9 5H55v8q2 8 9 8t9-9ZM45 50h10', 4) +
      fill('M42 75q4-3 8-1 4-2 8 1-3 6-8 6t-8-6Z', '#d81e4a'),
    top: '#fff',
  },
  // Bucket hat, stubble, toothpick.
  {
    face:
      eyes(-2, 52) +
      nose +
      [36, 42, 48, 54, 60, 64]
        .map((x, i) => `<circle cx="${x}" cy="${83 - (i % 2) * 4}" r="1.5" fill="${INK}"/>`)
        .join('') +
      line('M42 74h16', 4.5) +
      line('M56 74l19 6', 3) +
      shape('M30 32L34 8h32l4 24Z', '#ff9acb') +
      shape('M30 28h40l16 16q-36-9-72 0Z', '#ff9acb'),
    top: '#7fc8ff',
  },
  // Big curls and hoops.
  {
    back:
      [
        [22, 22, 17],
        [50, 6, 19],
        [78, 22, 17],
        [14, 46, 15],
        [86, 46, 15],
        [18, 68, 13],
        [82, 68, 13],
        [34, 10, 16],
        [66, 10, 16],
      ]
        .map(([x, y, r]) => dot(x!, y!, r!, BROWN, 5))
        .join('') + fill('M20 14h60v56H20Z', BROWN),
    face:
      fill('M24 44C24 14 76 14 76 44 72 34 64 28 56 30 44 24 30 30 24 44Z', BROWN) +
      eyes(3) +
      lashes +
      nose +
      lips() +
      [21, 79]
        .map(
          (x) =>
            `<circle cx="${x}" cy="74" r="7" fill="none" stroke="${INK}" stroke-width="7"/><circle cx="${x}" cy="74" r="7" fill="none" stroke="#ffd84a" stroke-width="3"/>`,
        )
        .join(''),
    top: '#ff9acb',
  },
  // Bald, with a beard that makes up for it.
  {
    face:
      shape('M25 56c8 8 14 6 25 6s17 2 25-6l2 18c0 20-14 32-27 32S23 94 23 74Z', AUBURN) +
      line('M42 74q8-4 16 0', 5, '#fff') +
      eyes(-2, 46) +
      line('M27 38l18-2M73 38l-18-2', 6, AUBURN) +
      line('M58 20q8 3 10 11', 4, '#fff'),
    top: '#8b7bff',
  },
  // A headscarf, and no patience.
  {
    back: shape('M12 104C4 66 6-4 50-4s46 70 38 108Z', '#8b7bff'),
    face:
      shape(
        'M50 6C22 6 16 34 20 60c3 22 16 38 30 38s27-16 30-38C84 34 78 6 50 6Zm0 18c17 0 24 12 23 28-1 20-10 34-23 34S28 72 27 52c-1-16 6-28 23-28Z',
        '#8b7bff',
      ) +
      eyes(2, 50) +
      line('M28 41q9-4 17 1M72 41q-9-4-17 1', 4) +
      nose +
      lips('#b83a5e'),
    top: '#5fe0d2',
  },
  // Cowboy hat, handlebar moustache.
  {
    face:
      eyes(0, 52) +
      line('M50 53l-4 9h7', 3.5) +
      fill(
        'M50 66c-7-4-15 0-19 5-3 4-8 3-9-1-2 9 6 14 13 11 6-2 10-6 15-10 5 4 9 8 15 10 7 3 15-2 13-11-1 4-6 5-9 1-4-5-12-9-19-5Z',
        BROWN,
      ) +
      shape('M30 32C30 6 36-6 44-2q6 4 12 0c8-4 14 8 14 34Z', '#d89a5b') +
      line('M31 25q19 6 38 0', 6) +
      shape('M4 26q8 10 26 8 20-3 40 0 18 2 26-8-4 20-46 20T4 26Z', '#d89a5b'),
    top: '#ff5c7a',
  },
  // A blunt fringe and black lipstick.
  {
    back: shape('M14 90C10 30 18 2 50 2s40 28 36 88H68V40H32v50Z', '#5b3fb8'),
    face:
      fill('M22 46C20 8 80 8 78 46 70 42 30 42 22 46Z', '#5b3fb8') +
      line('M38 24v14M50 22v16M62 24v14', 3) +
      eyes(-3, 51) +
      lashes +
      nose +
      lips(INK) +
      line('M39 90q11 6 22 0', 6),
    top: INK,
  },
  // Side parting, square glasses, a tie.
  {
    face:
      fill('M22 46C18 10 44 4 62 8c16 2 20 20 16 38-3-12-6-16-12-18-14 4-28 2-34-4-2 8-6 12-10 22Z', BROWN) +
      eyes(0, 50) +
      `<rect x="24" y="43" width="23" height="18" rx="4" fill="none" stroke="${INK}" stroke-width="4"/><rect x="53" y="43" width="23" height="18" rx="4" fill="none" stroke="${INK}" stroke-width="4"/>` +
      line('M47 50h6', 4) +
      line('M42 76h15', 4.5) +
      shape('M46 98h8l5 18H41Z', '#ff5c7a', 4),
    top: '#fff',
  },
  // Long blonde waves, swept over one side.
  {
    back: shape(
      'M16 96c-10-12 4-22-2-36C8 30 22 2 50 2s42 28 36 58c-6 14 8 24-2 36-12 6-24 0-24-10H40c0 10-12 16-24 10Z',
      BLONDE,
    ),
    face:
      shape('M24 58C20 24 32 8 54 10c18 2 26 20 22 46-6-10-10-20-14-28-10 14-28 14-38 30Z', BLONDE, 4) +
      eyes(3, 51) +
      lashes +
      nose +
      lips() +
      `<circle cx="66" cy="70" r="2" fill="${INK}"/>`,
    top: '#8b7bff',
  },
  // Locs and a headband.
  {
    back: [14, 24, 76, 86]
      .map(
        (x, i) =>
          line(`M${50 + (x - 50) * 0.6} 16Q${x} 30 ${x} ${i % 3 ? 86 : 74}`, 14) +
          line(`M${50 + (x - 50) * 0.6} 16Q${x} 30 ${x} ${i % 3 ? 86 : 74}`, 6, BROWN),
      )
      .join(''),
    face:
      shape('M22 36C20 4 80 4 78 36Z', BROWN) +
      line('M36 12l-4 18M50 8v20M64 12l4 18', 4) +
      shape('M21 28q29-8 58 0v10q-29-8-58 0Z', '#ffd84a', 4) +
      eyes(-2, 51) +
      nose +
      fill('M42 82q8-4 16 0-1 9-8 9t-8-9Z') +
      line('M42 75h16', 4.5),
    top: '#a6e34b',
  },
  // High ponytail and a sweatband.
  {
    back: shape('M56 6C70-16 100-8 96 24c-2 20-12 28-8 44-16-8-20-24-14-36Z', AUBURN),
    face:
      fill('M23 44C20 10 80 10 77 44 70 26 60 22 50 22S30 26 23 44Z', AUBURN) +
      shape('M22 30q28-12 56 0v9q-28-12-56 0Z', '#fff', 4) +
      eyes(0, 51) +
      line('M28 44l16-1M72 44l-16-1', 3.5) +
      nose +
      line('M43 77q8 0 13-4', 4.5) +
      [31, 36, 64, 69]
        .map((x, i) => `<circle cx="${x}" cy="${65 + (i % 2) * 3}" r="1.4" fill="${INK}"/>`)
        .join(''),
    top: '#4db4ff',
  },
  // A turban and a tidy beard.
  {
    face:
      fill('M25 52l5 6q6 6 20 5 14 1 20-5l5-6-2 16c-3 18-14 25-23 25s-20-7-23-25Z') +
      line('M43 74q7-3 14 0', 5, '#fff') +
      eyes(2, 47) +
      shape('M17 38C10 8 30-8 50-8s40 16 33 46Q66 24 50 22 34 24 17 38Z', '#ffa04d') +
      line('M50 22Q30 12 24 8M50 22Q34 0 40-6M50 22Q70 12 77 9M50 22Q66 2 62-5', 4),
    top: '#fff',
  },
  // Someone's gran, and she's winning.
  {
    back: [
      [26, 14, 13],
      [42, 4, 13],
      [60, 4, 13],
      [76, 14, 13],
      [18, 32, 12],
      [82, 32, 12],
      [20, 50, 10],
      [80, 50, 10],
    ]
      .map(([x, y, r]) => dot(x!, y!, r!, SILVER, 5))
      .join(''),
    face:
      fill('M24 42C26 16 74 16 76 42 66 28 34 28 24 42Z', SILVER) +
      eyes(-2, 51) +
      `<circle cx="37" cy="53" r="12" fill="none" stroke="#ff5c7a" stroke-width="4.5"/><circle cx="63" cy="53" r="12" fill="none" stroke="#ff5c7a" stroke-width="4.5"/>` +
      line('M49 52h2', 4.5, '#ff5c7a') +
      lips('#d81e4a', 76) +
      [36, 43, 50, 57, 64].map((x, i) => dot(x, 96 + [0, 4, 5, 4, 0][i]!, 4, '#fff', 3)).join(''),
    top: '#c3a3ff',
  },
  // A man bun and a goatee.
  {
    back: dot(50, 2, 11, BLONDE, 5),
    face:
      fill('M23 46C20 8 80 8 77 46 74 28 64 20 50 20S26 28 23 46Z', BLONDE) +
      eyes(0, 50) +
      line('M28 42h17M55 42h17', 5, AUBURN) +
      nose +
      shape('M40 70q10-5 20 0v10q-3 10-10 10t-10-10Z', BLONDE, 4) +
      line('M45 77h10', 4),
    top: INK,
  },
  // A sun hat she won't be taking off, and dark glasses.
  {
    back: shape('M20 84C14 50 22 20 50 20s36 30 30 64H66V50H34v34Z', INK),
    face:
      fill('M24 45h22v8q-2 9-11 9t-11-9ZM76 45H54v8q2 9 11 9t11-9Z') +
      line('M45 48h10', 4) +
      line('M30 50l5 6M60 50l5 6', 3, '#fff') +
      lips(LIPS, 73) +
      shape('M28 30C28 4 36-2 50-2s22 6 22 32Z', '#ffe9ad') +
      line('M29 24q21 7 42 0', 7, '#ff5c7a') +
      shape('M-2 38Q14 26 30 28q20 4 40 0 16-2 32 10-22 6-52 4T-2 38Z', '#ffe9ad'),
    top: '#ff5c7a',
  },
  // Two braids and a gap in her schedule.
  {
    back: [16, 84]
      .map(
        (x) =>
          [52, 68, 84].map((y) => dot(x, y, 9, BROWN, 5)).join('') +
          shape(`M${x - 5} 92h10l3 12h-16Z`, BROWN, 4),
      )
      .join(''),
    face:
      shape('M20 50C16 8 44 8 50 12 56 8 84 8 80 50 74 34 62 28 50 14 38 28 26 34 20 50Z', BROWN, 4) +
      eyes(2, 51) +
      lashes +
      nose +
      line('M42 76q8 3 16-1', 4.5),
    top: '#ffd84a',
  },
];

/** Character `n`, coloured in a player's colour. */
export function guestSvg(n: number, color: string): string {
  const g = GUESTS[n % GUESTS.length]!;
  return (
    `<svg class="gn-guest" viewBox="0 -14 100 124" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">` +
    `${g.back ?? ''}${shape('M4 112C6 95 24 94 38 90h24c14 4 32 5 34 22Z', g.top)}` +
    `${shape('M39 80v13q11 10 22 0V80Z', color)}${shape(HEAD, color)}${g.face}</svg>`
  );
}
export const GUEST_COUNT = GUESTS.length;

export type Mood = 'idle' | 'happy' | 'shocked' | 'thinking';

const TEAL = '#1fcfbc';
const JACKET = '#7a5cf0';
const limb = (d: string) => line(d, 20) + line(d, 9, JACKET);
const hand = (x: number, y: number) =>
  `<circle cx="${x}" cy="${y}" r="9" fill="${TEAL}" stroke="${INK}" stroke-width="6"/>`;
const mic = (x: number, y: number, r: number) =>
  `<g transform="translate(${x} ${y}) rotate(${r})">${shape('M-5 0L-3.5 34h7L5 0Z', INK, 3)}<circle cy="-7" r="11" fill="#fff" stroke="${INK}" stroke-width="6"/>${line('M-9-7H9', 3)}</g>`;
const reel = (x: number) =>
  `<g class="reel"><circle cx="${x}" cy="91" r="25" fill="#fff" stroke="${INK}" stroke-width="6"/>` +
  [0, 60, 120, 180, 240, 300]
    .map((a) => `<path d="M${x} 69v6" stroke="#b9a9e8" stroke-width="5" transform="rotate(${a} ${x} 91)"/>`)
    .join('') +
  '</g>';
const lid = (x: number, tilt: number) =>
  `<g class="lid"><path d="M${x - 25} 91a25 25 0 0 1 50 0Z" fill="#12a394" stroke="${INK}" stroke-width="6" transform="rotate(${tilt} ${x} 91)"/></g>`;
const only = (moods: string, inner: string) => `<g data-for="${moods}">${inner}</g>`;

/** Dubs, a cassette in a dinner jacket. CSS (`dubs.css`) animates the moods. */
export function dubsSvg(mood: Mood = 'idle'): string {
  return (
    `<svg class="dubs" data-mood="${mood}" viewBox="0 0 240 290" role="img" aria-label="Dubs, your host" stroke-linejoin="round" stroke-linecap="round">` +
    `<ellipse cx="120" cy="280" rx="66" ry="7" fill="${INK}" opacity=".16"/>` +
    // Trousers and loafers.
    line('M96 176L92 264M144 176l4 88', 17) +
    fill('M102 278H62q0-13 30-18h10ZM138 278h40q0-13-30-18h-10Z') +
    `<g class="dubs-body">` +
    only('idle thinking shocked', limb('M36 130Q14 158 40 172') + hand(44, 172)) +
    shape('M36 34h168q10 0 10 10v122q0 10-10 10H36q-10 0-10-10V44q0-10 10-10Z', TEAL, 7) +
    shape('M42 63h156v56H42Z', '#ffe156', 6) +
    // Jacket: dark lapels over a white shirt front, and a bow tie.
    shape('M26 136h188v30q0 10-10 10H36q-10 0-10-10Z', JACKET, 7) +
    shape('M82 136h76l-38 38Z', '#fff', 6) +
    reel(84) +
    reel(156) +
    `<g class="pupils"><circle cx="86" cy="96" r="10" fill="${INK}"/><circle cx="158" cy="96" r="10" fill="${INK}"/><circle cx="90" cy="93" r="3" fill="#fff"/><circle cx="162" cy="93" r="3" fill="#fff"/></g>` +
    only('idle happy thinking', lid(84, 6) + lid(156, -6)) +
    only('idle', line('M62 51h40M138 49q20-8 42 1', 7)) +
    only('happy', line('M62 51q20-9 40 0M138 51q20-9 42 0', 7)) +
    only('thinking', line('M62 52h40M138 22q22-12 42 1', 7)) +
    only('shocked', line('M62 22q20-12 40 0M138 22q20-12 42 0', 7)) +
    only('idle', line('M104 127q18 5 34-6', 6)) +
    only('thinking', line('M108 127h26', 6)) +
    only('happy', shape('M96 112h48q-3 19-24 19t-24-19Z', '#fff', 6)) +
    only('shocked', `<ellipse cx="120" cy="125" rx="9" ry="8" fill="${INK}"/>`) +
    shape('M120 150l-22-10v20ZM120 150l22-10v20Z', '#ff5c7a', 4.5) +
    only('idle', limb('M204 130Q232 142 206 158') + mic(196, 128, 12) + hand(200, 154)) +
    only(
      'happy',
      `<g class="wave">${limb('M204 128Q234 104 222 72')}${mic(222, 44, 8)}${hand(222, 68)}</g>` +
        limb('M36 130Q8 112 22 84') +
        hand(22, 80),
    ) +
    only('shocked', limb('M204 130Q236 160 206 172') + hand(200, 172)) +
    only('thinking', limb('M204 134Q234 168 168 134') + hand(160, 132)) +
    `</g></svg>`
  );
}

/** Each game's icon, on a 64×64 grid. */
const GAME_ICONS: Record<GameId, string> = {
  reverse:
    '<path d="M12 8h40a8 8 0 0 1 8 8v24a8 8 0 0 1-8 8H30L17 59V48h-5a8 8 0 0 1-8-8V16a8 8 0 0 1 8-8Z" fill="#1FCFBC" stroke="#2A1A4A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M31 17v22L15 28ZM50 17v22L34 28Z" fill="#fff" stroke="#2A1A4A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
  quip: '<path d="M27 31L10 50q-3 5 1 8t8-1L37 40Z" fill="#6C5CFF" stroke="#2A1A4A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="40" cy="24" r="17" fill="#FFD23F" stroke="#2A1A4A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M30 14L50 34M40 8L56 24M24 24L40 40" fill="none" stroke="#2A1A4A" stroke-width="3" stroke-linecap="round"/><path d="M27 33l10 9" fill="none" stroke="#2A1A4A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M50 44l-6 9h8l-5 8" fill="none" stroke="#FF4F6D" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
  // A joke-shop disguise.
  bluff:
    '<path d="M3 20q8-8 20-2M61 20q-8-8-20-2" fill="none" stroke="#2a1a4a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" style="stroke-width:6"/><path d="M27 26h10l4 16q0 7-9 7t-9-7Z" fill="#ff9c85" stroke="#2a1a4a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17" cy="31" r="11" fill="#fff" stroke="#2a1a4a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="47" cy="31" r="11" fill="#fff" stroke="#2a1a4a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M32 46c-7-4-19 0-23 12 9 3 18 1 23-4 5 5 14 7 23 4-4-12-16-16-23-12Z" fill="#2a1a4a" stroke="#2a1a4a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
  sketch:
    '<path d="M6 56q8-10 14-3t13 0 13-1 11-2" fill="none" stroke="#FF4F9A" stroke-width="6" stroke-linecap="round"/><path d="M16 47l3-15L43 8q3-3 6 0l6 6q3 3 0 6L31 44Z" fill="#FFD23F" stroke="#2A1A4A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M38 13l12 12 5-5q3-3 0-6l-6-6q-3-3-6 0Z" fill="#FF7FA5" stroke="#2A1A4A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M19 32l12 12-15 3Z" fill="#FFF1D6" stroke="#2A1A4A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M16 47l1.200-6 4.800 4.800Z" fill="#2A1A4A"/>',
  // Two in a crowd and one in shades.
  oddone:
    '<path d="M2 60c0-12 6-15 13-15s13 3 13 15ZM36 60c0-12 6-15 13-15s13 3 13 15Z" fill="#fff" stroke="#2a1a4a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="15" cy="33" r="9" fill="#fff" stroke="#2a1a4a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="49" cy="33" r="9" fill="#fff" stroke="#2a1a4a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 61c0-15 8-18 18-18s18 3 18 18Z" fill="#2a1a4a" stroke="#2a1a4a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="32" cy="25" r="15" fill="#ff5c7a" stroke="#2a1a4a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M18 20h28l-2 6q-1 4-6 4-4 0-5-6h-2q-1 6-5 6-5 0-6-4Z" fill="#2a1a4a"/><path d="M27 34h9" fill="none" stroke="#2a1a4a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" style="stroke-width:3"/>',
  hottakes:
    '<path d="M33 4C36 14 52 20 54 38 55 52 45 60 32 60S9 52 10 38C11 30 16 27 18 18c5 2 7 6 8 10C32 22 34 14 33 4Z" fill="#ff4a2e" stroke="#2a1a4a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M33 32c2 6 9 9 9 17 0 5-4 9-10 9s-10-4-10-9c0-5 4-7 5-11 3 1 4 3 5 5 1-4 2-7 1-11Z" fill="#ffd43b" stroke="#2a1a4a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" style="stroke-width:3"/>',
  doodle:
    '<path d="M6 25C8 10 20 6 32 6S56 10 58 25q1 7-6 7h-6q-6 0-6-6v-4q-8-3-16 0v4q0 6-6 6h-6q-7 0-6-7Z" fill="#8B5CF6" stroke="#2A1A4A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 14q6-3 12-3" fill="none" stroke="#CDB8FF" stroke-width="4" stroke-linecap="round"/><path d="M14 33c0 12 12 12 12 4s-12-4-8 8 18 8 16-1-12-2-6 9 18 6 26-1" fill="none" stroke="#2A1A4A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M50 50l9-9 4 4-9 9-6 2Z" transform="translate(-2 2)" fill="#FFD23F" stroke="#2A1A4A" stroke-width="3" stroke-linejoin="round"/>',
};

export const gameIconSvg = (id: GameId): string =>
  `<svg class="gn-game-icon" viewBox="0 0 64 64" aria-hidden="true">${GAME_ICONS[id]}</svg>`;
