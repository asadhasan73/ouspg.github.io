// The page layout exposes these colours as CSS variables. Social cards use them directly.
export const colours = {
  ink: '#281d1a',
  'ink-muted': '#554c47',
  accent: '#913e2b',
  line: '#dbd3cb',
  'line-strong': '#aba099',
  paper: '#fff',
  surface: '#f7f5f2',
  'surface-subtle': '#faf8f5',
} as const;

export const fonts = { body: 'Geist', heading: 'Sora' } as const;

const tokens = {
  ...colours,
  'font-body': `"${fonts.body} Variable", Helvetica, Arial, sans-serif`,
  'font-heading': `"${fonts.heading} Variable", sans-serif`,
};

export const brandVars = Object.fromEntries(
  Object.entries(tokens).map(([name, value]) => [`--${name}`, value]),
);
