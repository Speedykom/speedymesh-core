import React from 'react';

/**
 * A column definition for EntityTable.
 *
 * `render` returns the cell content for a row and is reused for both the
 * desktop table and the mobile card layout — define a column once, it works
 * in both. Brand color comes from whatever the caller's `render` returns;
 * the table chrome itself is neutral (grays only), so a rebrand flows from
 * the Tailwind config alone.
 */
export type Column<T> = {
  /** Stable key, also used as the React key for the cell. */
  key: string;
  /** Column header content (already translated by the caller). */
  header: React.ReactNode;
  /** Optional width as a Tailwind class fragment, e.g. 'w-[22%]'. */
  widthClass?: string;
  /** Cell renderer. */
  render: (row: T) => React.ReactNode;
  /** Render full-width at the top of the mobile card instead of as a labelled
   *  field row (used for the identity/profile and actions columns). */
  mobilePrimary?: boolean;
  /** Override the label shown on mobile; defaults to `header`. */
  mobileLabel?: string;
  /** Suppress the mobile field label entirely (e.g. actions). */
  mobileHideLabel?: boolean;
};

export type EntityTableProps<T> = {
  columns: Column<T>[];
  rows: T[];
  /** Extracts a stable React key for each row. */
  rowKey: (row: T) => string;
  /** Shown (in the card body) when there are no rows and not loading. */
  emptyState?: React.ReactNode;
  /** Replaces the whole body while loading. */
  loadingState?: React.ReactNode;
  isLoading?: boolean;
  /** Optional footer (pagination) rendered below the table. */
  footer?: React.ReactNode;
  /** Minimum table width before horizontal scroll kicks in on desktop. */
  minWidthClass?: string;
  /**
   * When true, the table renders WITHOUT its own card wrapper
   * (no bg/border/rounded/shadow) so it can slot inside an existing card.
   * Defaults to false — standalone usage gets the card.
   */
  bare?: boolean;
  /** Applied to the card wrapper (ignored when `bare`), e.g. for tour/test targeting. */
  testId?: string;
  /** Pin the header row while the table body scrolls. Requires
   *  `bodyMaxHeightClass` to actually create a scrollable area. */
  stickyHeader?: boolean;
  /** Tailwind max-height class (e.g. 'max-h-[60vh]') applied to the desktop
   *  table's own scroll wrapper, so a pinned footer (e.g. pagination) stays
   *  visible below it instead of scrolling away with the rows. */
  bodyMaxHeightClass?: string;
  /** Accessible description for the semantic desktop table. */
  ariaLabel?: string;
};

/**
 * Responsive, role-agnostic table of domain entities.
 *
 * Desktop (md+): a real <table>. Mobile (<md): one card per row, each field
 * labelled by its column header. Use `bare` to drop the card wrapper when
 * embedding inside an existing card.
 */
export default function EntityTable<T>({
  columns,
  rows,
  rowKey,
  emptyState,
  loadingState,
  isLoading,
  footer,
  minWidthClass = 'min-w-[820px]',
  bare = false,
  testId,
  stickyHeader = false,
  bodyMaxHeightClass,
  ariaLabel,
}: EntityTableProps<T>) {
  const primaryCols = columns.filter((c) => c.mobilePrimary);
  const fieldCols = columns.filter((c) => !c.mobilePrimary);

  const body = (() => {
    if (isLoading && loadingState) return loadingState;
    if (rows.length === 0 && emptyState) return emptyState;

    return (
      <>
        {/* ── Mobile: card per row ── */}
        <div className="md:hidden divide-y divide-gray-100">
          {rows.map((row) => (
            <div
              key={rowKey(row)}
              className="p-4 hover:bg-gray-50/50 transition-colors"
            >
              {primaryCols.length > 0 && (
                <div className="flex items-start justify-between gap-3 mb-3">
                  {primaryCols.map((col, i) => (
                    <div
                      key={col.key}
                      className={i === 0 ? 'min-w-0 flex-1' : 'flex-shrink-0'}
                    >
                      {col.render(row)}
                    </div>
                  ))}
                </div>
              )}
              <div className="space-y-2 pl-1">
                {fieldCols.map((col) => (
                  <div
                    key={col.key}
                    className="flex items-center gap-2 flex-wrap"
                  >
                    {!col.mobileHideLabel && (
                      <span className="text-[12px] text-gray-400 w-20 flex-shrink-0">
                        {col.mobileLabel ?? col.header}
                      </span>
                    )}
                    <span className="text-[13px] text-gray-600 break-all">
                      {col.render(row)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* ── Desktop: table ── */}
        <div
          className={`hidden md:block overflow-x-auto ${bodyMaxHeightClass ? `${bodyMaxHeightClass} overflow-y-auto` : ''}`}
        >
          <table
            aria-label={ariaLabel}
            className={`w-full ${minWidthClass} text-left border-collapse table-fixed`}
          >
            <thead
              className={`bg-neutral-50 border-b border-gray-200 ${stickyHeader ? 'sticky top-0 z-10' : ''}`}
            >
              <tr>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    scope="col"
                    className={`py-4 px-3 lg:px-5 text-[13px] font-medium text-gray-500 whitespace-nowrap ${col.widthClass ?? ''}`}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((row) => (
                <tr
                  key={rowKey(row)}
                  className="hover:bg-gray-50/50 transition-colors"
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className="py-4 px-3 lg:px-5 align-middle min-w-0 overflow-hidden"
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  })();

  // `bare`: no card wrapper — caller supplies the surrounding card.
  if (bare) {
    return (
      <>
        {body}
        {footer}
      </>
    );
  }

  return (
    <div
      data-testid={testId}
      className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm"
    >
      {body}
      {footer}
    </div>
  );
}
