export const COLOR_OPTIONS = [
  'Black',
  'White',
  'Blue',
  'Cream',
  'Mustard',
  'Brown',
  'Pink',
  'Green',
  'Golden',
  'Grey',
  'Check',
  'Lining',
  'Multicolor',
];

/** Colors are stored on each piece as one comma-separated string. */
export function parseColors(value: string | null | undefined) {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/** List order, not tick order, so the bill reads the same every time. Unknown older values are kept. */
export function formatColors(colors: string[]) {
  const unique = [...new Set(colors)];
  return [
    ...COLOR_OPTIONS.filter((color) => unique.includes(color)),
    ...unique.filter((color) => !COLOR_OPTIONS.includes(color)),
  ].join(', ');
}
