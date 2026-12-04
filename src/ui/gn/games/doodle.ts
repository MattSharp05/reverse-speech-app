import { unpackDrawing } from '../../../games/doodle/pack';
import { DOODLE_MAX_COORDS, TEXT_MAX } from '../../../games/doodle/rules';
import type { PlayerId } from '../../../platform/module';
import { h } from '../../dom';
import { autoSubmit, avatar, draftInput, drafts, nameTag, waitingRow } from '../core';
import { drawingView, drawPad, padStrokes } from './canvas';
import { answerBox, lookUp, phoneHead, phoneNote, tvHead } from './common';
import { buzz, play } from '../sound';
import type { GameUi, PhoneCtx, TvCtx } from './types';

interface EntryView {
  author: PlayerId;
  kind: 'text' | 'drawing';
  text: string | null;
  /** Packed (see `games/doodle/pack.ts`). */
  drawing: string | null;
}

interface View {
  phase: 'write' | 'draw' | 'guess' | 'show' | 'done';
  deadline: number | null;
  step: number;
  steps: number;
  chain: number;
  chains: number;
  starter: PlayerId | null;
  entries: EntryView[] | null;
  waiting: PlayerId[];
  scores: Record<PlayerId, number>;
  gained: Record<PlayerId, number>;
}

interface Priv {
  done: boolean;
  suggestion: string | null;
  text: string | null;
  drawing: string | null;
}

const stepKicker = (v: View) => `Step ${v.step + 1} of ${v.steps}`;

function entryCard(e: EntryView, players: TvCtx['players'], big: boolean, i: number): HTMLElement {
  const author = players.get(e.author);
  const drawing = e.drawing !== null ? unpackDrawing(e.drawing) : null;
  return h(
    'article',
    { class: `gn-entry${big ? ' big' : ''}`, style: `--i:${i}`, 'data-testid': 'entry' },
    e.kind === 'drawing'
      ? drawing && drawing.length
        ? drawingView(drawing, 'entry-drawing')
        : h('p', { class: 'gn-entry-empty' }, 'Ran out of time!')
      : h('p', { class: 'gn-entry-text' }, `“${e.text ?? ''}”`),
    h(
      'footer',
      { class: 'gn-by' },
      avatar(author, 'sm'),
      nameTag(author),
      h('span', { class: 'gn-muted' }, e.kind === 'drawing' ? ' drew' : i === 0 ? ' wrote' : ' guessed'),
    ),
  );
}

function tv({ room, view: v, players, paused }: TvCtx<View>): HTMLElement {
  switch (v.phase) {
    case 'write':
      return h(
        'section',
        { class: 'gn-stage' },
        tvHead(stepKicker(v), 'Write something for someone else to draw', v.deadline, paused),
        h('p', { class: 'gn-lead' }, 'Stuck? Your phone has a suggestion.'),
        h('div', { class: 'gn-big-icon', 'aria-hidden': 'true' }, '✍️'),
        waitingRow(room, v.waiting, 'Still writing:'),
      );
    case 'draw':
      return h(
        'section',
        { class: 'gn-stage' },
        tvHead(stepKicker(v), 'Draw what’s on your phone', v.deadline, paused),
        h('div', { class: 'gn-big-icon', 'aria-hidden': 'true' }, '🖍️'),
        waitingRow(room, v.waiting, 'Still drawing:'),
      );
    case 'guess':
      return h(
        'section',
        { class: 'gn-stage' },
        tvHead(stepKicker(v), 'What’s that drawing? Guess on your phone', v.deadline, paused),
        h('div', { class: 'gn-big-icon', 'aria-hidden': 'true' }, '🤔'),
        waitingRow(room, v.waiting, 'Still guessing:'),
      );
    case 'show': {
      const entries = v.entries ?? [];
      const starter = v.starter ? players.get(v.starter) : undefined;
      const latest = entries.length - 1;
      return h(
        'section',
        { class: 'gn-stage' },
        tvHead(
          `Chain ${v.chain + 1} of ${v.chains}`,
          h('span', {}, nameTag(starter), '’s chain'),
          null,
          paused,
        ),
        h(
          'div',
          { class: 'gn-chain' },
          entries.map((e, i) => entryCard(e, players, i === latest, i)),
        ),
      );
    }
    case 'done':
      return h(
        'section',
        { class: 'gn-stage center' },
        h('p', { class: 'gn-kicker' }, 'Telephone Doodle'),
        h('h1', { class: 'gn-huge' }, 'That’s a wrap!'),
        h('p', { class: 'gn-lead' }, `${v.chains} chains, zero accurate drawings.`),
      );
  }
}

function phone({ view: v, priv, send, paused, sending }: PhoneCtx<View, Priv>): HTMLElement {
  if (!priv) return phoneNote('⏳', 'One moment…');
  const working = v.phase === 'write' || v.phase === 'draw' || v.phase === 'guess';
  if (working && priv.done) return phoneNote('📨', 'Passed on!', 'Waiting for everyone else.', 'passed');
  switch (v.phase) {
    case 'write': {
      const key = 'doodle-start';
      const input = draftInput(key, {});
      // Time's up: what's typed goes, or the suggestion.
      autoSubmit('doodle-write', v.deadline, paused, () => {
        const text = (drafts.get(key) ?? '').trim() || priv.suggestion;
        drafts.delete(key);
        if (text) send({ type: 'write', text });
      });
      return h(
        'div',
        { class: 'gn-phone-stack' },
        phoneHead('Write something to draw', v.deadline, paused),
        priv.suggestion
          ? h(
              'button',
              {
                class: 'gn-choice',
                type: 'button',
                'data-testid': 'use-suggestion',
                onclick: () => {
                  play('submit');
                  buzz();
                  send({ type: 'write', text: priv.suggestion });
                },
              },
              h('small', {}, 'Use this suggestion'),
              h('span', {}, priv.suggestion),
            )
          : null,
        h('p', { class: 'gn-hint center' }, 'or write your own'),
        answerBox({
          input,
          draft: key,
          placeholder: 'A penguin doing taxes…',
          max: TEXT_MAX,
          button: 'Pass it on',
          disabled: sending,
          testId: 'doodle-write',
          onSubmit: (text) => {
            drafts.delete(key);
            send({ type: 'write', text });
          },
        }),
      );
    }
    case 'draw': {
      const key = `doodle-${v.step}`;
      // Time's up: whatever is drawn goes (the host fills in a blank if nothing is).
      autoSubmit(`${key}-draw`, v.deadline, paused, () => {
        const drawing = padStrokes(key);
        if (drawing.length) send({ type: 'draw', drawing });
      });
      return h(
        'div',
        { class: 'gn-phone-stack' },
        phoneHead('Draw this', v.deadline, paused),
        h('p', { class: 'gn-prompt small', 'data-testid': 'prompt' }, priv.text ?? '???'),
        drawPad(key, (drawing) => send({ type: 'draw', drawing }), sending, DOODLE_MAX_COORDS),
      );
    }
    case 'guess': {
      const drawing = priv.drawing !== null ? unpackDrawing(priv.drawing) : null;
      const key = `doodle-guess-${v.step}`;
      autoSubmit(`${key}-auto`, v.deadline, paused, () => {
        const text = (drafts.get(key) ?? '').trim();
        drafts.delete(key);
        if (text) send({ type: 'guess', text });
      });
      return h(
        'div',
        { class: 'gn-phone-stack' },
        phoneHead('What is this?', v.deadline, paused),
        drawing && drawing.length
          ? drawingView(drawing, 'guess-drawing')
          : h('p', { class: 'gn-hint' }, 'They ran out of time. Make something up!'),
        answerBox({
          input: draftInput(key, {}),
          draft: key,
          placeholder: 'Your best guess',
          max: TEXT_MAX,
          button: 'Pass it on',
          disabled: sending,
          testId: 'doodle-guess',
          onSubmit: (text) => {
            drafts.delete(key);
            send({ type: 'guess', text });
          },
        }),
      );
    }
    default:
      return lookUp();
  }
}

export const doodleUi: GameUi = { tv, phone };
