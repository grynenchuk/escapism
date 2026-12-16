import '../auth/auth.css';
import './account.css';

import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { type Role, useMe } from '@/features/auth/session';
import { Notice } from '@/shared/components/Notice';
import { SheetRow } from '@/shared/components/Sheet';

import { AccountCover } from './AccountCover';
import { EmailSection } from './sections/EmailSection';
import { LeaveSection } from './sections/LeaveSection';
import { PasswordSection } from './sections/PasswordSection';
import { type Draft, ProfileSection } from './sections/ProfileSection';
import { SessionsSection } from './sections/SessionsSection';

// Typed by the API's roles, so a new role cannot be left without a name.
const ROLE_NAMES: Record<Role, string> = {
  reader: 'читач',
  author: 'автор',
  moderator: 'модератор',
  editor: 'редактор',
  administrator: 'адміністратор',
  super_administrator: 'головний адміністратор',
};

/** Only reached inside RequireAuth, so the person is known. */
export function AccountPage() {
  const me = useMe().data;
  const [params] = useSearchParams();
  // What is typed in the profile form, shown on the cover before it is saved.
  const [draft, setDraft] = useState<Draft>(null);
  if (!me) return null;
  const welcome = Boolean(params.get('welcome'));
  return (
    <SheetRow note="Мій аркуш" className="account-page">
      <title>Налаштування · Escapism</title>
      <AccountCover
        alias={draft?.['alias'] ?? me.alias}
        slug={draft?.['slug'] ?? me.slug}
        open={draft ? draft['is_public'] === 'yes' : me.is_public}
        roles={me.roles.map((role) => ROLE_NAMES[role]).join(', ')}
        emailConfirmed={me.email_verified}
        welcome={welcome}
      />
      {welcome ? (
        <div className="mt-6">
          <Notice tone="success" title="Вітаємо в Escapism!">
            Ми надіслали лист, щоб підтвердити адресу.
          </Notice>
        </div>
      ) : null}
      <div className="account-pages">
        <div className="account-column">
          <ProfileSection me={me} onDraft={setDraft} />
          {me.has_password ? <PasswordSection /> : null}
        </div>
        <div className="account-column">
          <EmailSection me={me} />
          <SessionsSection />
        </div>
        <div className="account-wide">
          <LeaveSection me={me} />
        </div>
      </div>
    </SheetRow>
  );
}
