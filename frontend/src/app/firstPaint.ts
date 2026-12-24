let heroLead = '';
/** The line under the heading of the home page as the server wrote it, with
 * the counts: shown until the page has its own (Azerbaijani only). */
export const firstHeroLead = () => heroLead;

/** The server shows the top of the page in #first before the scripts have come
 * (backend/internal/web). It lies over the page until the page has a heading
 * of its own in the same place, so nothing blinks or moves. */
export function dropFirstPaint(root: HTMLElement, now = false): void {
  const first = document.getElementById('first');
  if (!first) return;
  if (!now) heroLead = first.querySelector('.hero .lead')?.textContent ?? '';
  const drop = () => {
    watch.disconnect();
    window.clearTimeout(timer);
    first.remove();
  };
  const watch = new MutationObserver(() => {
    if (root.querySelector('h1')) drop();
  });
  // A page that never gets a heading (an error without one) is not hidden.
  const timer = window.setTimeout(drop, 5000);
  if (now) drop();
  else watch.observe(root, { childList: true, subtree: true });
}
