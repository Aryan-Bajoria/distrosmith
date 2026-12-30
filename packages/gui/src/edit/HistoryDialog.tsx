import { getEditor, useEditor } from '../state/editor.ts';
import { Button, Dialog } from '../ui/controls.tsx';

export function HistoryDialog({ onClose }: { onClose: () => void }) {
  const { past, present, future } = useEditor((state) => state.history);
  const entries = [...past, present, ...future];
  const now = past.length;
  return (
    <Dialog title="Changes since opening" onClose={onClose}>
      <ol className="history">
        {entries.map(({ label }, i) => (
          <li key={i} className={i > now ? 'ahead' : ''}>
            <button
              type="button"
              aria-current={i === now || undefined}
              onClick={() => getEditor().jump(i - now)}
            >
              {i === 0 ? 'As opened' : label}
              {i === now && <small>Now</small>}
              {i > now && <small>Undone</small>}
            </button>
          </li>
        ))}
      </ol>
      {entries.length === 1 && (
        <p className="note">
          Nothing has changed yet. Every change appears here, and choosing one goes back to it.
        </p>
      )}
      {now > 0 && <Button onClick={() => getEditor().jump(-now)}>Go back to how it was opened</Button>}
    </Dialog>
  );
}
