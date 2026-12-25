/** Pauses every sound and video of the page except `keep`. */
export function hushOthers(keep?: EventTarget | null) {
  for (const x of document.querySelectorAll<HTMLMediaElement>('audio, video')) if (x !== keep && !x.paused) x.pause();
}
