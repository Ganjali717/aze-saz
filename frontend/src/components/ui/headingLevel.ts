import { createContext, useContext } from 'react';

// Semantic heading level for card titles. Visual size stays with the
// component's own prop, so the outline can follow the page (h1 → h2 → h3,
// WCAG 1.3.1 / axe heading-order) without changing how anything looks.
export type HeadingLevel = 2 | 3 | 4;

export const HeadingLevelContext = createContext<HeadingLevel>(3);

export function useHeadingLevel(): HeadingLevel {
  return useContext(HeadingLevelContext);
}
