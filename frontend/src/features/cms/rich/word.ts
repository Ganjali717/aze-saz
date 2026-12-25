// What Word puts on the clipboard, in blocks the editor knows (QA #231): its
// lists are paragraphs with a sign in the text, and our texts have no tables.

const levelOf = (p: Element) => Number(/mso-list:\s*l\d+\s+level(\d+)/i.exec(p.getAttribute('style') ?? '')?.[1] ?? 0);
const isMark = (x: Element) => /mso-list:\s*ignore/i.test(x.getAttribute('style') ?? '');

function lists(doc: Document) {
  const items = [...doc.body.querySelectorAll('p')].filter((p) => levelOf(p) > 0);
  /** The open list of each level. */
  let open: { list: Element; level: number }[] = [];
  let last: Element | null = null; // the paragraph or list the next item follows
  for (const p of items) {
    const level = levelOf(p);
    const sign = [...p.querySelectorAll('span')].find(isMark);
    const numbered = /^\s*\(?[\p{L}\d]{1,4}[.)]/u.test(sign?.textContent ?? '') && !/^\s*o\s/.test(sign?.textContent ?? '');
    sign?.remove();
    if (p.previousElementSibling !== last) open = [];
    open = open.filter((x) => x.level <= level);
    let top = open.at(-1);
    if (!top || top.level < level) {
      const list = doc.createElement(numbered ? 'ol' : 'ul');
      const parent = top?.list.lastElementChild;
      if (parent) parent.append(list);
      else {
        p.before(list);
        last = list;
      }
      top = { list, level };
      open.push(top);
    }
    const li = doc.createElement('li');
    const text = doc.createElement('p');
    text.append(...p.childNodes);
    li.append(text);
    top.list.append(li);
    p.remove();
  }
}

function tables(doc: Document) {
  // Inner tables first: they become the text of their cell.
  for (const table of [...doc.body.querySelectorAll('table')].reverse()) {
    const rows = [...table.querySelectorAll('tr')].map((tr) => {
      const p = doc.createElement('p');
      [...tr.children].filter((c) => /^t[dh]$/i.test(c.tagName)).forEach((cell, i) => {
        if (i > 0) p.append(' | ');
        const parts = [...cell.querySelectorAll('p, li')];
        (parts.length > 0 ? parts : [cell]).forEach((x, k) => {
          if (k > 0) p.append(' ');
          p.append(...x.childNodes);
        });
      });
      return p;
    });
    table.replaceWith(...rows);
  }
}

export function fromWord(html: string): string {
  if (!/mso-list|<table/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  lists(doc);
  tables(doc);
  return doc.body.innerHTML;
}
