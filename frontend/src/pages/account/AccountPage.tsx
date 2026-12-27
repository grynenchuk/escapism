import '../auth/auth.css';
import './account.css';

import { Bell, LogOut, ShieldCheck, Trophy, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { ROLE_NAMES } from '@/features/auth/roles';
import { useMe } from '@/features/auth/session';
import { Notice } from '@/shared/components/Notice';
import { SheetRow } from '@/shared/components/Sheet';

import { AccountCover } from './AccountCover';
import { ContestRightsSection } from './sections/ContestRightsSection';
import { EmailSection } from './sections/EmailSection';
import { LeaveSection } from './sections/LeaveSection';
import { NotificationsSection } from './sections/NotificationsSection';
import { PasswordSection } from './sections/PasswordSection';
import { type Draft, ProfileSection } from './sections/ProfileSection';
import { SessionsSection } from './sections/SessionsSection';

const CATEGORIES = [
  { id: 'profile', label: 'Профіль', about: 'Ім’я, адреса, про себе', icon: UserRound },
  { id: 'security', label: 'Вхід і безпека', about: 'Пошта, пароль, пристрої', icon: ShieldCheck },
  { id: 'notifications', label: 'Сповіщення', about: 'Про що повідомляти', icon: Bell },
  { id: 'contests', label: 'Конкурси', about: 'Мої можливості та заявки', icon: Trophy },
  { id: 'account', label: 'Обліковий запис', about: 'Вийти, призупинити, видалити', icon: LogOut },
] as const;

/** Only reached inside RequireAuth, so the person is known. */
export function AccountPage() {
  const me = useMe().data;
  const [params] = useSearchParams();
  // What is typed in the profile form, shown on the cover before it is saved.
  const [draft, setDraft] = useState<Draft>(null);
  if (!me) return null;
  const welcome = Boolean(params.get('welcome'));
  // The category lives in the address, so it can be linked and returned to.
  const current = CATEGORIES.find((item) => item.id === params.get('tab'))?.id ?? 'profile';
  return (
    <SheetRow note="Мій аркуш" className="account-page">
      <title>Налаштування · Escapism</title>
      <h1 className="font-display text-3xl font-medium">Налаштування</h1>
      <div className="account-pages">
        <nav aria-label="Розділи налаштувань" className="account-menu">
          {CATEGORIES.map(({ id, label, about, icon: Icon }) => (
            <Link
              key={id}
              to={{ search: `?tab=${id}` }}
              replace
              preventScrollReset
              aria-current={id === current ? 'page' : undefined}
            >
              <Icon aria-hidden="true" className="size-5 flex-none" />
              <span>
                {label}
                <small aria-hidden="true">{about}</small>
              </span>
            </Link>
          ))}
        </nav>
        {/* Every category stays mounted, so switching does not lose what was typed. */}
        <div className="account-panel" hidden={current !== 'profile'}>
          <AccountCover
            alias={draft?.['alias'] ?? me.alias}
            slug={draft?.['slug'] ?? me.slug}
            open={draft ? draft['is_public'] === 'yes' : me.is_public}
            roles={me.roles.map((role) => ROLE_NAMES[role]).join(', ')}
            emailConfirmed={me.email_verified}
            welcome={welcome}
            photo={me.appearance['photo']}
          />
          {welcome ? (
            <Notice tone="success" title="Вітаємо в Escapism!">
              Ми надіслали лист, щоб підтвердити адресу.
            </Notice>
          ) : null}
          <ProfileSection me={me} onDraft={setDraft} />
        </div>
        <div className="account-panel" hidden={current !== 'security'}>
          <EmailSection me={me} />
          {me.has_password ? <PasswordSection /> : null}
          <SessionsSection />
        </div>
        <div className="account-panel" hidden={current !== 'notifications'}>
          <NotificationsSection />
        </div>
        <div className="account-panel" hidden={current !== 'contests'}>
          <ContestRightsSection />
        </div>
        <div className="account-panel" hidden={current !== 'account'}>
          <LeaveSection me={me} />
        </div>
      </div>
    </SheetRow>
  );
}
