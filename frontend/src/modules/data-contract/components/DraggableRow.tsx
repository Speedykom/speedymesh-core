import type { ReactNode } from 'react';
import { GripVertical } from 'lucide-react';
import { Reorder, useDragControls, type DragControls } from 'framer-motion';

/** One table row that can be dragged to a new place, but only from its handle,
 * so typing, selecting text and clicking inside the row keep working. Use it
 * inside `<Reorder.Group as="tbody">`. */
export function DraggableRow({
  value,
  className,
  testId,
  fresh,
  children,
}: {
  /** The item this row stands for: the same value the group lists in `values`. */
  value: unknown;
  className: string;
  testId: string;
  /** Marks a row that was just added, so the page can scroll to it. */
  fresh?: boolean;
  children: (controls: DragControls) => ReactNode;
}) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      as="tr"
      value={value}
      dragListener={false}
      dragControls={controls}
      whileDrag={{
        scale: 1.01,
        boxShadow: '0 8px 24px rgba(15, 23, 42, 0.18)',
        backgroundColor: '#ffffff',
        zIndex: 20,
      }}
      className={className}
      data-testid={testId}
      data-fresh={fresh}
    >
      {children(controls)}
    </Reorder.Item>
  );
}

/** The dotted grip of a draggable row. Hold it to drag; with it focused, the
 * up and down arrow keys move the row too. */
export function DragHandle({
  controls,
  enabled,
  label,
  disabledHint,
  onMove,
  testId,
  className = '',
}: {
  controls: DragControls;
  enabled: boolean;
  label: string;
  /** Tooltip while dragging is switched off, e.g. during a search. */
  disabledHint?: string;
  /** Called with -1 (up) or 1 (down) when an arrow key is pressed. */
  onMove: (delta: -1 | 1) => void;
  testId: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={!enabled}
      aria-label={label}
      title={enabled ? label : disabledHint}
      onPointerDown={(e) => {
        if (!enabled) return;
        e.preventDefault();
        controls.start(e);
      }}
      onKeyDown={(e) => {
        if (!enabled) return;
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const button = e.currentTarget;
        onMove(e.key === 'ArrowUp' ? -1 : 1);
        // keep the focus on the handle after the row moves
        requestAnimationFrame(() => button.focus());
      }}
      className={`flex h-8 w-6 cursor-grab touch-none items-center justify-center rounded text-gray-400 transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-primary/40 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-30 ${className}`}
      data-testid={testId}
    >
      <GripVertical className="h-4 w-4" />
    </button>
  );
}

/** Class for a table cell that turns into a labelled block on small screens:
 * the table becomes one card per row, each cell showing its column title
 * (from the cell's `data-label`) above it. */
export const CARD_CELL =
  'max-md:block max-md:px-0 max-md:py-1 max-md:before:content-[attr(data-label)] max-md:before:block max-md:before:mb-1 max-md:before:text-[11px] max-md:before:text-muted';
