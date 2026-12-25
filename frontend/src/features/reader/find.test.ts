import { expect, it } from 'vitest';
import { findIn, joinItems, markHits } from './find';

it('finds words as the search of the site does', () => {
  const { text } = joinItems([{ str: 'İsgəndərin', hasEOL: true }, { str: 'sazı. isgəndərin' }]);
  expect(findIn(text, 'ISGENDERIN', 3).map((h) => text.slice(h.start, h.end))).toEqual(['İsgəndərin', 'isgəndərin']);
  expect(findIn(text, 'isgəndərin sazı', 3)).toHaveLength(1); // over the end of a line
  expect(findIn(text, '  ', 3)).toEqual([]);
  expect(findIn(text, 'yoxdur', 3)).toEqual([]);
});

it('marks a hit that lies in two pieces, and takes the marks away again', () => {
  const items = [{ str: 'Aşıq Ələs' }, { str: 'gər' }];
  const divs = items.map((x) => { const d = document.createElement('span'); d.textContent = x.str; return d; });
  const { text, starts } = joinItems(items);
  const hits = findIn(text, 'elesger', 1);
  markHits(divs, starts, hits, hits[0]);
  expect(divs.map((d) => d.innerHTML)).toEqual(['Aşıq <mark class="now">Ələs</mark>', '<mark class="now">gər</mark>']);
  markHits(divs, starts, []);
  expect(divs.map((d) => d.innerHTML)).toEqual(['Aşıq Ələs', 'gər']);
});
