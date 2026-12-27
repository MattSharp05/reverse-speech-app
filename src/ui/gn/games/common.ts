import { h } from '../../dom';
import type { PublicPlayer, PublicRoom } from '../../../net/gnProtocol';
import type { PlayerId } from '../../../platform/module';
import type { Mood } from '../cast';
import { autoSubmit, avatar, crew, drafts, dubs, timer } from '../core';
import { buzz, play } from '../sound';

/** Whose phone this is, for the notes that show their character. */
let me: PublicPlayer | undefined;
export const setMe = (player: PublicPlayer | undefined): void => void (me = player);

/** A big phone message: the player's own character (or Dubs in a mood), title, line. */
export function phoneNote(
  who: 'me' | Mood,
  title: string,
  line?: string | Node | null,
  testId?: string,
): HTMLElement {
  return h(
    'div',
    { class: 'gn-note', 'data-testid': testId },
    h('div', { class: 'gn-note-art' }, who === 'me' ? avatar(me, 'lg') : dubs(who)),
    h('h2', {}, title),
    line ? h('p', {}, line) : null,
  );
}

export const lookUp = (line = 'Look at the TV!') => phoneNote('happy', line, null, 'look-up');

/** The phone's header for a phase: what to do, and the time left. */
export function phoneHead(title: string, deadline: number | null, paused: boolean): HTMLElement {
  return h('div', { class: 'gn-phone-head' }, h('h2', {}, title), timer(deadline, paused));
}

/** The TV's header for a phase: big instruction, a subtitle, the countdown. */
export function tvHead(
  kicker: string,
  title: string | Node,
  deadline: number | null,
  paused: boolean,
): HTMLElement {
  return h(
    'header',
    { class: 'gn-tv-head' },
    h('div', {}, h('p', { class: 'gn-kicker' }, kicker), h('h1', { class: 'gn-tv-title' }, title)),
    timer(deadline, paused, true),
  );
}

/**
 * The TV while everyone's busy on their phones: Dubs says what to do in one big bubble, and
 * the players stand beside him, popping in as they finish.
 */
export function promptStage(o: {
  room: PublicRoom;
  kicker: string;
  title: string | Node;
  lead?: string;
  deadline: number | null;
  paused: boolean;
  waiting: PlayerId[];
  label: string;
}): HTMLElement {
  return h(
    'section',
    { class: 'gn-stage prompt' },
    h(
      'header',
      { class: 'gn-tv-head' },
      h('p', { class: 'gn-kicker' }, o.kicker),
      timer(o.deadline, o.paused, true),
    ),
    h(
      'div',
      { class: 'gn-say' },
      h('h1', { class: 'gn-tv-title' }, o.title),
      o.lead ? h('p', { class: 'gn-lead' }, o.lead) : null,
    ),
    h('div', { class: 'gn-floor' }, dubs('thinking'), crew(o.room, o.waiting, o.deadline, o.label)),
  );
}

/** A text box with a submit button; Enter submits, and so does running out of time. */
export function answerBox(options: {
  draft: string;
  placeholder: string;
  max: number;
  button: string;
  disabled?: boolean;
  multiline?: boolean;
  testId?: string;
  /** The phase's deadline: whatever is typed by then goes in. */
  deadline: number | null;
  paused: boolean;
  onSubmit(text: string): void;
  input: HTMLInputElement | HTMLTextAreaElement;
}): HTMLElement {
  const { input } = options;
  input.placeholder = options.placeholder;
  input.maxLength = options.max;
  input.setAttribute('enterkeyhint', 'send');
  input.setAttribute('data-testid', `${options.testId ?? 'answer'}-input`);
  const counter = h('span', { class: 'gn-counter' }, '');
  const button = h(
    'button',
    {
      class: 'gn-btn primary',
      type: 'button',
      disabled: options.disabled,
      'data-testid': `${options.testId ?? 'answer'}-submit`,
    },
    options.button,
  );
  const sync = () => {
    counter.textContent = `${input.value.length}/${options.max}`;
    button.disabled = Boolean(options.disabled) || !input.value.trim();
  };
  const submit = () => {
    const text = input.value.trim();
    if (!text || options.disabled) return;
    play('submit');
    buzz();
    options.onSubmit(text);
  };
  input.addEventListener('input', sync);
  input.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Enter' && !(e as KeyboardEvent).shiftKey) {
      e.preventDefault();
      submit();
    }
  });
  button.addEventListener('click', submit);
  sync();
  autoSubmit(options.draft, options.deadline, options.paused, () => {
    const text = (drafts.get(options.draft) ?? '').trim();
    if (text) options.onSubmit(text);
  });
  return h('div', { class: 'gn-answer' }, input, h('div', { class: 'gn-answer-row' }, counter, button));
}

/** A tall choice button for votes and picks. */
export function choiceButton(
  label: string,
  options: {
    disabled?: boolean;
    note?: string;
    /** Shown beside the label when the choice is a person. */
    player?: PublicPlayer;
    selected?: boolean;
    testId?: string;
    onClick(): void;
  },
): HTMLButtonElement {
  const button = h(
    'button',
    {
      class: `gn-choice${options.selected ? ' selected' : ''}${options.player ? ' person' : ''}`,
      type: 'button',
      disabled: options.disabled,
      'data-testid': options.testId,
    },
    options.player ? avatar(options.player, 'lg') : null,
    h('span', {}, label),
    options.note ? h('small', {}, options.note) : null,
  );
  button.addEventListener('click', () => {
    play('submit');
    buzz();
    options.onClick();
  });
  return button;
}

export const letter = (i: number) => String.fromCharCode(65 + i);
