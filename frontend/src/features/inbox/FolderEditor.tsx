import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { type Folder, NAME_LENGTH } from './folders';

export interface Choice {
  key: string;
  name: string;
  group: boolean;
}

/** Making or changing a folder: its name and which chats are in it. Takes the place of the list. */
export function FolderEditor({
  folder,
  choices,
  onSave,
  onRemove,
  onCancel,
}: {
  /** Nothing for a new folder. */
  folder: Folder | null;
  choices: Choice[];
  onSave: (name: string, chats: string[]) => void;
  onRemove?: (() => void) | undefined;
  onCancel: () => void;
}) {
  const [name, setName] = useState(folder?.name ?? '');
  const [chosen, setChosen] = useState(() => new Set(folder?.chats));

  return (
    <form
      className="msg-folder"
      aria-label={folder ? `Тека «${folder.name}»` : 'Нова тека'}
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) onSave(name.trim(), [...chosen]);
      }}
    >
      <input
        className="msg-folder-name"
        aria-label="Назва теки"
        placeholder="Назва теки, напр. «Навчання»"
        maxLength={NAME_LENGTH}
        value={name}
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        onChange={(event) => {
          setName(event.target.value);
        }}
      />
      <fieldset>
        <legend>Які чати в теці</legend>
        {choices.map((choice) => (
          <label key={choice.key}>
            <input
              type="checkbox"
              checked={chosen.has(choice.key)}
              onChange={(event) => {
                const next = new Set(chosen);
                if (event.target.checked) next.add(choice.key);
                else next.delete(choice.key);
                setChosen(next);
              }}
            />
            <span>{choice.name}</span>
            {choice.group ? <small>спільнота</small> : null}
          </label>
        ))}
        {choices.length ? null : <p className="sp-empty">Поки немає жодного чату.</p>}
      </fieldset>
      <div className="msg-folder-actions">
        <button type="submit" className="sp-button" disabled={!name.trim()}>
          Зберегти
        </button>
        <button type="button" className="sp-button is-quiet" onClick={onCancel}>
          Скасувати
        </button>
        {onRemove ? (
          <button type="button" className="sp-action" aria-label="Видалити теку" onClick={onRemove}>
            <Trash2 aria-hidden="true" size={18} />
          </button>
        ) : null}
      </div>
    </form>
  );
}
