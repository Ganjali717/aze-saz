import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom does not lay out, so it has no scrolling.
if (typeof Element !== 'undefined') Element.prototype.scrollIntoView = () => undefined;

afterEach(() => {
  cleanup();
});
