import type { TokenGroup, TokenSwatch } from './token-groups';

function Swatch({ label, cssVar, twClass }: TokenSwatch) {
  return (
    <div className="flex flex-col items-start gap-1 w-28">
      <div
        className="w-full h-12 rounded-md border border-secondary-200"
        style={{ background: `rgb(var(${cssVar}))` }}
      />
      <span className="text-xs font-medium opacity-80">{label}</span>
      <code className="text-[11px] opacity-60">{twClass}</code>
    </div>
  );
}

export default function TokenSwatchGrid({ groups }: { groups: TokenGroup[] }) {
  return (
    <div className="space-y-8">
      {groups.map((group) => (
        <div key={group.name} className="space-y-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold capitalize">{group.name}</h3>
            {group.status === 'unused' && (
              <span className="text-[11px] font-medium text-warning-hover bg-warning/10 px-2 py-0.5 rounded-full">
                unused
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            {group.swatches.map((swatch) => (
              <Swatch key={swatch.cssVar} {...swatch} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
