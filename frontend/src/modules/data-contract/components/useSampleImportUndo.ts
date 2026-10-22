import { useRef, useState } from 'react';

/** What the sample rows were before the last import, so Undo can put them back.
 *
 * Undo restores the whole rows as they were, so it would take any later change
 * away too. The next change to the rows (typing, adding, removing or moving a
 * row) therefore calls `end`, which drops the saved rows and the message. */
export function useSampleImportUndo<Snapshot>() {
  const snapshot = useRef<Snapshot | null>(null);
  // How many rows the last import brought in: drives the message with Undo.
  const [importedCount, setImportedCount] = useState<number | null>(null);

  return {
    importedCount,
    /** An import was applied: keep what was there before it. */
    save: (before: Snapshot, imported: number) => {
      snapshot.current = before;
      setImportedCount(imported);
    },
    /** Undo: hand back what was there before, once. */
    take: (): Snapshot | null => {
      const before = snapshot.current;
      snapshot.current = null;
      setImportedCount(null);
      return before;
    },
    /** A later change to the rows: Undo is no longer possible. */
    end: () => {
      snapshot.current = null;
      setImportedCount(null);
    },
    /** Hide the message, keeping Undo possible. */
    dismiss: () => setImportedCount(null),
  };
}
