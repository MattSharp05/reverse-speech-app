import type { PlayerId } from '../../../platform/module';
import { h } from '../../dom';
import { avatar, dubs, nameTag, scoreList } from '../core';
import { choiceButton, lookUp, phoneHead, phoneNote, promptStage, tvHead } from './common';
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
    return promptStage({
      room,
      kicker: kicker(v),
      title: v.question,
      lead: 'Pick someone on your phone. Score by picking who the group picks.',
      deadline: v.deadline,
      paused,
      waiting: v.waiting,
      label: 'Still answering:',
    });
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
      { class: 'gn-floor' },
      dubs('happy'),
      h(
        'div',
        { class: 'gn-lineup' },
        counts.map((r) =>
          h(
            'div',
            { class: `gn-candidate${v.top?.includes(r.id) ? ' top' : ''}`, 'data-testid': 'hot-candidate' },
            h(
              'div',
              { class: 'gn-votes' },
              r.voters.map((voter) => avatar(players.get(voter), 'sm')),
            ),
            avatar(players.get(r.id), 'lg'),
            h('b', {}, `${players.get(r.id)?.name ?? '?'} · ${r.voters.length}`),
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
  if (!priv) return phoneNote('thinking', 'One moment…');
  if (v.phase !== 'answer') {
    const gained = v.gained[me.id];
    return v.phase === 'reveal' && gained
      ? phoneNote('me', `+${gained} points`, 'Look at the TV!', 'hot-gained')
      : lookUp();
  }
  if (priv.picked)
    return phoneNote(
      'me',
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
          player: players.get(id),
          disabled: sending,
          testId: `hot-pick-${players.get(id)?.name ?? id}`,
          onClick: () => send({ type: 'pick', player: id }),
        }),
      ),
    ),
  );
}

export const hotTakesUi: GameUi = { tv, phone };
