import { useMutation } from '@tanstack/react-query';

import { FormError } from '@/features/auth/AuthForm';
import type { Me } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';

import { Section } from './Section';

export function EmailSection({ me }: { me: Me }) {
  const resend = useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/auth/verify-email/resend')),
  });
  return (
    <Section number="03" title="Електронна адреса">
      <p className="mt-3 break-words">{me.email}</p>
      <div className="mt-4">
        {me.email_verified ? (
          <p className="text-quiet">
            Підтверджено{me.has_google ? ', вхід через Google увімкнено' : ''}.
          </p>
        ) : resend.isSuccess ? (
          <Notice tone="success" title="Лист надіслано. Посилання діє три дні." />
        ) : (
          <div className="grid gap-4">
            <Notice tone="warning" title="Адресу ще не підтверджено.">
              Відкрий посилання з листа, який ми надіслали після реєстрації.
            </Notice>
            <FormError error={resend.error} />
            <div>
              <Button
                look="secondary"
                busy={resend.isPending}
                onClick={() => {
                  resend.mutate();
                }}
              >
                Надіслати лист ще раз
              </Button>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}
