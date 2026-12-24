import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useGradually } from './useGradually';

const items = Array.from({ length: 300 }, (_, i) => i);
const seen: number[] = [];
function List() {
  const shown = useGradually(items);
  seen.push(shown.length);
  return <ul>{shown.map((i) => <li key={i}>{i}</li>)}</ul>;
}

it('draws a few at first and then every one', async () => {
  render(<List />);
  expect(await screen.findByText('299')).toBeTruthy();
  expect(screen.getAllByRole('listitem')).toHaveLength(300);
  expect(seen[0]).toBe(12);
});
