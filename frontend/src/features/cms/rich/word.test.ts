import { expect, it } from 'vitest';
import { fromWord } from './word';

const item = (level: number, sign: string, text: string) =>
  `<p class=MsoListParagraph style='margin-left:36pt;mso-list:l0 level${String(level)} lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>${sign}<span style='font:7pt "Times"'>&nbsp;&nbsp; </span></span></span><![endif]>${text}</p>`;
const body = (html: string) => {
  const d = new DOMParser().parseFromString(fromWord(html), 'text/html').body;
  d.querySelectorAll('span').forEach((s) => { s.replaceWith(...s.childNodes); });
  for (const x of d.querySelectorAll('*')) for (const a of [...x.attributes]) x.removeAttribute(a.name);
  return d.innerHTML.replace(/<!--.*?-->/g, '').replace(/\s+/g, ' ').trim();
};

it('a list of Word is a list', () => {
  expect(body(`<p>Əvvəl</p>${item(1, '·', 'Saz')}${item(1, '·', '<b>Söz</b>')}<p>Sonra</p>${item(1, '1.', 'Bir')}${item(1, '2.', 'İki')}`)).toBe(
    '<p>Əvvəl</p><ul><li><p>Saz</p></li><li><p><b>Söz</b></p></li></ul><p>Sonra</p><ol><li><p>Bir</p></li><li><p>İki</p></li></ol>',
  );
});

it('a list inside a list', () => {
  expect(body(item(1, '·', 'A') + item(2, 'o', 'B') + item(2, 'o', 'C') + item(1, '·', 'D'))).toBe('<ul><li><p>A</p><ul><li><p>B</p></li><li><p>C</p></li></ul></li><li><p>D</p></li></ul>');
});

it('a table is a line per row with its cells apart', () => {
  expect(body('<table><tr><td><p>hüceyrə 1</p></td><td><p>hüceyrə 2</p></td></tr><tr><td>üç</td><td><p>dörd</p><p>beş</p></td></tr></table>')).toBe('<p>hüceyrə 1 | hüceyrə 2</p><p>üç | dörd beş</p>');
});

it('other text is not touched', () => {
  expect(fromWord('<p>Salam</p>')).toBe('<p>Salam</p>');
});
