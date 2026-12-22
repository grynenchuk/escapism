import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';

import { ME } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import { ButtonLink } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { PageHeading } from '@/shared/components/PageHeading';
import { SheetRow } from '@/shared/components/Sheet';

import { useLinkToken } from './PasswordPages';
import { Loader } from '@/shared/components/Loader';

export function VerifyEmailPage() {
  const token = useLinkToken();
  const client = useQueryClient();
  const verify = useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/auth/verify-email', { body: { token } })),
    onSuccess: () => client.invalidateQueries({ queryKey: ME }),
  });
  const { mutate } = verify;
  const sent = useRef(false);

  // A link works once, so it is sent once even when React runs effects twice in development.
  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    mutate();
  }, [token, mutate]);

  return (
    <SheetRow note="Адреса">
      <PageHeading title="Підтвердження адреси" />
      <div className="mt-8 grid max-w-prose gap-6">
        {!token ? (
          <Notice tone="warning" title="У посиланні бракує частини.">
            Відкрий посилання з листа повністю.
          </Notice>
        ) : verify.isSuccess ? (
          <>
            <Notice tone="success" title="Адресу підтверджено. Дякуємо!" />
            <div>
              <ButtonLink to="/account?tab=security">До налаштувань</ButtonLink>
            </div>
          </>
        ) : verify.isError ? (
          <Notice tone="error" title={verify.error.message}>
            Новий лист можна замовити в{' '}
            <Link to="/account?tab=security" className="underline">
              налаштуваннях
            </Link>
            .
          </Notice>
        ) : (
          <Loader label="Перевіряємо посилання…" />
        )}
      </div>
    </SheetRow>
  );
}
