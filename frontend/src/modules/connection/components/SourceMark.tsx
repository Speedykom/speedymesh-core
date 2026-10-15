// A small monogram tile per source type, so a DHIS2 connection and a
// database read differently at a glance. The colors identify a source type
// (data, like a chart series color), not part of the theme, so they are set
// inline rather than as theme tokens.
const MARKS: Record<string, { text: string; color: string }> = {
  dhis2: { text: 'D2', color: '#2c6693' },
  fhir: { text: 'FH', color: '#c2492f' },
  rest_api: { text: 'API', color: '#5b4bb7' },
  web_file: { text: 'CSV', color: '#1f7a5a' },
};
const FALLBACK_COLOR = '#6b7280';

interface SourceMarkProps {
  type: string;
  size?: 'sm' | 'md';
}

export default function SourceMark({ type, size = 'md' }: SourceMarkProps) {
  const mark = MARKS[type] ?? {
    text: type.slice(0, 2).toUpperCase(),
    color: FALLBACK_COLOR,
  };
  const box =
    size === 'sm'
      ? 'w-7 h-7 rounded-[7px] text-[10px]'
      : 'w-10 h-10 rounded-[9px] text-[12px]';
  return (
    <span
      aria-hidden
      style={{ backgroundColor: mark.color }}
      className={`${box} inline-flex flex-shrink-0 items-center justify-center font-mono font-bold text-white`}
    >
      {mark.text}
    </span>
  );
}
