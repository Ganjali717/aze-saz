// Spacing only from the scale (design audit, EM 23.12): margin, padding and
// gap take var(--sp-*) tokens from styles/tokens.css; bare px are refused,
// except 0 and 1px (hairline offsets).
const spacing = '/^(margin|padding)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$|^(row-|column-)?gap$/';
const barePx = '/(^|[\\s(,*/+-])(?!0px\\b)(?!1px\\b)\\d*\\.?\\d+px\\b/';

export default {
  rules: {
    'declaration-property-value-disallowed-list': [{ [spacing]: [barePx] }, { message: 'Use a spacing token var(--sp-*) from styles/tokens.css (bare px only 0 and 1px).' }],
  },
};
