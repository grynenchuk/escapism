import type { Role } from './session';

// Typed by the API's roles, so a new role cannot be left without a name.
export const ROLE_NAMES: Record<Role, string> = {
  reader: 'читач',
  author: 'автор',
  moderator: 'модератор',
  editor: 'редактор',
  administrator: 'адміністратор',
  super_administrator: 'головний адміністратор',
};
