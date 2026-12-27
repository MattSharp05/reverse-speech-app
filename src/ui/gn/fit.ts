/**
 * The TV never scrolls. Everything on it is sized in em, so when a screen is taller than the
 * space under the bar (ten players, long answers, a small laptop), its font size comes down
 * until it fits, and the layout reflows as it goes.
 */

const SMALLEST = 0.3;

export function fitScreen(root: HTMLElement): void {
  const frame = root.querySelector<HTMLElement>('.gn-fit');
  const body = frame?.firstElementChild as HTMLElement | null | undefined;
  if (!frame || !body) return;
  const fits = (scale: number): boolean => {
    body.style.fontSize = scale === 1 ? '' : `${scale}em`;
    // Layout sizes, which animations don't affect.
    return body.offsetHeight <= frame.clientHeight + 1 && body.scrollWidth <= frame.clientWidth + 1;
  };
  // Its own height while measuring, not stretched (or, with `overflow: hidden`, cut) to the frame's.
  body.style.alignSelf = 'start';
  if (!fits(1)) {
    let low = SMALLEST;
    let high = 1;
    for (let i = 0; i < 7; i++) {
      const mid = (low + high) / 2;
      if (fits(mid)) low = mid;
      else high = mid;
    }
    fits(low);
  }
  body.style.alignSelf = '';
}
