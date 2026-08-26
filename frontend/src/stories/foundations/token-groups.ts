export type TokenStatus = 'active' | 'unused';

export type TokenSwatch = {
  label: string;
  cssVar: string;
  twClass: string;
};

export type TokenGroup = {
  name: string;
  status: TokenStatus;
  swatches: TokenSwatch[];
};

const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

function shadeSwatches(family: string): TokenSwatch[] {
  return SHADES.map((shade) => ({
    label: String(shade),
    cssVar: `--color-${family}-${shade}`,
    twClass: `bg-${family}-${shade}`,
  }));
}

function stateSwatches(family: string): TokenSwatch[] {
  return [
    { label: 'DEFAULT', cssVar: `--color-${family}`, twClass: `bg-${family}` },
    {
      label: 'hover',
      cssVar: `--color-${family}-hover`,
      twClass: `bg-${family}-hover`,
    },
  ];
}

export const colorTokenGroups: TokenGroup[] = [
  {
    name: 'primary',
    status: 'active',
    swatches: [...shadeSwatches('primary'), ...stateSwatches('primary')],
  },
  {
    name: 'secondary',
    status: 'active',
    swatches: [...shadeSwatches('secondary'), ...stateSwatches('secondary')],
  },
  {
    name: 'bright',
    status: 'active',
    swatches: stateSwatches('bright'),
  },
  {
    name: 'accent',
    status: 'unused',
    swatches: stateSwatches('accent'),
  },
  {
    name: 'success',
    status: 'active',
    swatches: stateSwatches('success'),
  },
  {
    name: 'warning',
    status: 'active',
    swatches: stateSwatches('warning'),
  },
  {
    name: 'danger',
    status: 'active',
    swatches: stateSwatches('danger'),
  },
  {
    name: 'info',
    status: 'unused',
    swatches: stateSwatches('info'),
  },
];
