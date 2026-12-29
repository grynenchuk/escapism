import './message-item.css';

/** Said above the field after a message was removed here, while it can still be brought back. */
export function HiddenNote({ onUndo }: { onUndo: (() => void) | null }) {
  if (!onUndo) return null;
  return (
    <p className="msg-hidden" role="status">
      <span>Повідомлення прибрано в тебе на цьому пристрої.</span>
      <button type="button" onClick={onUndo}>
        Повернути
      </button>
    </p>
  );
}
