import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import '../i18n/office';

// jsdom does not lay out, so it has no scrolling.
if (typeof Element !== 'undefined') Element.prototype.scrollIntoView = () => undefined;

afterEach(() => {
  cleanup();
});
