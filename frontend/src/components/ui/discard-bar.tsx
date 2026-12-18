import { Button } from '@/components/ui/button';

/** Inline "discard unsaved changes?" prompt shown by Dialog / Drawer when closing a dirty form. */
export function DiscardBar({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  return (
    <div
      role="alertdialog"
      aria-label="Discard unsaved changes"
      className="flex items-center justify-between gap-3 border-t border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"
    >
      <span>You have unsaved changes. Discard them?</span>
      <span className="flex gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onKeep}>
          Keep editing
        </Button>
        <Button type="button" size="sm" onClick={onDiscard}>
          Discard
        </Button>
      </span>
    </div>
  );
}
