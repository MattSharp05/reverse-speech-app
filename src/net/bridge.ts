import type { Channel } from './channel';

/**
 * Phones-only rooms: one phone is both the host and a player. The host and that phone's player
 * share the room's one channel through this bridge: what the host sends goes out to the room and
 * to the local player; what the local player sends reaches the host directly (the host answers
 * anything others need, such as clips); and messages from the room reach both.
 */
export function bridge<M>(room: Channel<M>): { host: Channel<M>; player: Channel<M> } {
  const hostHandlers: ((m: M) => void)[] = [];
  const playerHandlers: ((m: M) => void)[] = [];
  let open = true;
  // Delivered asynchronously and copied, as a real channel would.
  const deliver = (handlers: ((m: M) => void)[], message: M) => {
    const copy = structuredClone(message);
    queueMicrotask(() => {
      if (open) for (const handler of handlers) handler(copy);
    });
  };
  room.onMessage((message) => {
    for (const handler of hostHandlers) handler(message);
    for (const handler of playerHandlers) handler(message);
  });
  return {
    host: {
      send(message) {
        room.send(message);
        deliver(playerHandlers, message);
      },
      onMessage: (handler) => void hostHandlers.push(handler),
      close() {
        open = false;
        room.close();
      },
    },
    player: {
      send: (message) => deliver(hostHandlers, message),
      onMessage: (handler) => void playerHandlers.push(handler),
      // The room's channel closes with the host.
      close: () => undefined,
    },
  };
}
