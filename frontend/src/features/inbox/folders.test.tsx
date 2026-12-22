import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FolderEditor } from './FolderEditor';

describe('FolderEditor', () => {
  it('saves the name and the chosen chats', async () => {
    const save = vi.fn();
    render(
      <FolderEditor
        folder={null}
        choices={[
          { key: 'c:verse', name: 'Клуб', group: true },
          { key: 'p:1', name: 'Марта', group: false },
        ]}
        onSave={save}
        onCancel={vi.fn()}
      />,
    );
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: 'Зберегти' })).toBeDisabled();
    await user.type(screen.getByRole('textbox', { name: 'Назва теки' }), ' Поезія ');
    await user.click(screen.getByRole('checkbox', { name: /Клуб/ }));
    await user.click(screen.getByRole('button', { name: 'Зберегти' }));
    expect(save).toHaveBeenCalledWith('Поезія', ['c:verse']);
  });
});
