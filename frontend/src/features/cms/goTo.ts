/** Opens what hides the field of the editor and puts the cursor into it. */
export function goTo(name: string) {
  const box = document.querySelector<HTMLElement>(`.cms-editor [data-field="${CSS.escape(name)}"]`) ?? document.querySelector<HTMLElement>('.cms-editor [data-field="editorial"]');
  if (!box) return;
  box.closest('details')?.setAttribute('open', '');
  box.scrollIntoView({ block: 'center' });
  // The text itself before the buttons over it.
  const el = box.querySelector<HTMLElement>('[contenteditable=true]') ?? box.querySelector<HTMLElement>('input, textarea, select') ?? box.querySelector<HTMLElement>('button');
  el?.focus({ preventScroll: true });
}
