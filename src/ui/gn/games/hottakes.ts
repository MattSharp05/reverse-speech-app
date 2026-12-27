import type { PlayerId } from '../../../platform/module';
import { h } from '../../dom';
import { avatar, nameTag, scoreList, waitingRow } from '../core';
import { choiceButton, lookUp, phoneHead, phoneNote, tvHead } from './common';
import type { GameUi, PhoneCtx, TvCtx } from './types';

interface View {
  phase: 'answer' | 'reveal' | 'done';
  deadline: number | null;
  index: number;
  count: number;
  question: string;
  picks: Record<PlayerId, PlayerId> | null;
  top: PlayerId[] | null;
  waiting: PlayerId[];
  scores: Record<PlayerId, number>;
  gained: Record<PlayerId, number>;
}

interface Priv {
  picked: PlayerId | null;
}

const kicker = (v: View) => `Question ${v.index + 1} of ${v.count}`;

function tv({ room, view: v, players, paused }: TvCtx<View>): HTMLElement {
  if (v.phase === 'done')
    return h(
      'section',
      { class: 'gn-stage' },
      tvHead('Hot Takes', 'Scores', null, paused),
      scoreList(room, v.scores, v.gained),
    );
  const ids = room.game?.players ?? [];
  if (v.phase === 'answer') {
    return h(
      'section',
      { class: 'gn-stage' },
      tvHead(kicker(v), v.question, v.deadline, paused),
      h('p', { class: 'gn-lead' }, 'Pick someone on your phone. Score by picking who the group picks.'),
      waitingRow(room, v.waiting, 'Still answering:'),
    );
  }
  // Reveal.
  const counts = ids
    .map((id) => ({
      id,
      voters: Object.entries(v.picks ?? {})
        .filter(([, t]) => t === id)
        .map(([voter]) => voter),
    }))
    .filter((r) => r.voters.length)
    .sort((a, b) => b.voters.length - a.voters.length);
  const top = (v.top ?? []).map((id) => players.get(id));
  return h(
    'section',
    { class: 'gn-stage reveal' },
    tvHead(kicker(v), v.question, null, paused),
    top.length
      ? h(
          'div',
          { class: 'gn-banner', 'data-testid': 'hot-top' },
          'The group says: ',
          top.map((p) => p?.name).join(' & '),
        )
      : h('p', { class: 'gn-lead' }, 'Nobody picked anyone!'),
    h(
      'div',
      { class: 'gn-bars' },
      counts.map((r, i) =>
        h(
          'div',
          {
            class: `gn-bar-row${v.top?.includes(r.id) ? ' top' : ''}`,
            style: `--i:${i}; --n:${r.voters.length}; --total:${ids.length}`,
          },
          h('div', { class: 'gn-by' }, avatar(players.get(r.id), 'md'), nameTag(players.get(r.id))),
          h('div', { class: 'gn-bar-fill' }, h('span', {}, String(r.voters.length))),
          h(
            'div',
            { class: 'gn-votes' },
            r.voters.map((voter) => avatar(players.get(voter), 'sm')),
          ),
        ),
      ),
    ),
  );
}

function phone({
  view: v,
  priv,
  send,
  paused,
  sending,
  room,
  players,
  me,
}: PhoneCtx<View, Priv>): HTMLElement {
  if (!priv) return phoneNote('⏳', 'One moment…');
  if (v.phase !== 'answer') {
    const gained = v.gained[me.id];
    return v.phase === 'reveal' && gained
      ? phoneNote('🔥', `+${gained} points`, 'Look at the TV!', 'hot-gained')
      : lookUp();
  }
  if (priv.picked)
    return phoneNote(
      '✅',
      'Locked in',
      h('span', {}, 'You picked ', nameTag(players.get(priv.picked))),
      'answered',
    );
  return h(
    'div',
    { class: 'gn-phone-stack' },
    phoneHead('Pick someone', v.deadline, paused),
    h('p', { class: 'gn-prompt small' }, v.question),
    h(
      'div',
      { class: 'gn-choices grid' },
      (room.game?.players ?? []).map((id) =>
        choiceButton(id === me.id ? `${players.get(id)?.name} (me)` : (players.get(id)?.name ?? '?'), {
          disabled: sending,
          testId: `hot-pick-${players.get(id)?.name ?? id}`,
          onClick: () => send({ type: 'pick', player: id }),
        }),
      ),
    ),
  );
}

export const hotTakesUi: GameUi = { tv, phone };
