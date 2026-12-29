/**
 * The light colours of packages/ui/src/tokens.css, for what is drawn on an AI site, where that file does not
 * reach. Only values and placeholders have a colour.
 */
export const C = {
  page: '#fcfcfd',
  panel: '#ffffff',
  ink: '#1b1e2b',
  muted: '#5b6070',
  line: '#e5e6eb',
  wash: '#eeeff4',
  primaryHover: '#323647',
  value: '#fbe6b2',
  valueInk: '#4b3608',
  tag: '#dfe4fa',
  tagInk: '#35428a',
  focus: '#4f5d9f',
};

/** What lifts a box off the site, whatever that has for a background */
export const RAISED = `0 0 0 1px ${C.line}, 0 14px 34px -12px rgba(27, 37, 85, 0.36)`;
