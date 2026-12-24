// The site does not know who is signed in to the CMS: the session cookie is
// out of its reach. The office leaves a mark in the browser, which only
// decides whether a hint for editors is shown; it gives no rights.
const KEY = 'cms.here';

export function markEditor(here: boolean): void {
  try {
    if (here) window.localStorage.setItem(KEY, '1');
    else window.localStorage.removeItem(KEY);
  } catch {
    // no storage: no hint
  }
}

export function editorHere(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}
