import { afterEach, describe, expect, it, vi } from 'vitest';
import { dropFirstPaint } from './firstPaint';

const start = () => {
  document.body.innerHTML = '<div id="first"><h1>Aşıqlar</h1></div><div id="root"></div>';
  return document.getElementById('root') as HTMLElement;
};
const first = () => document.getElementById('first');

describe('the first paint of the server', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });
  it('stays until the page has its own heading', async () => {
    const root = start();
    dropFirstPaint(root);
    root.innerHTML = '<p>Yüklənir…</p>';
    await Promise.resolve();
    expect(first()).toBeTruthy();
    root.innerHTML = '<h1>Aşıqlar</h1>';
    await Promise.resolve();
    expect(first()).toBeNull();
  });
  it('does not hide a page without a heading for long', () => {
    vi.useFakeTimers();
    dropFirstPaint(start());
    vi.advanceTimersByTime(5000);
    expect(first()).toBeNull();
  });
  it('goes at once in another language', () => {
    dropFirstPaint(start(), true);
    expect(first()).toBeNull();
  });
});
