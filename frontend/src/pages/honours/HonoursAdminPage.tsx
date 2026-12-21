import '@/features/honours/honours.css';

import { useState } from 'react';

import { useAdminAction } from '@/features/honours/admin';
import { Chips } from '@/features/honours/AdminParts';
import { Achievements } from '@/features/honours/AdminAchievements';
import { Awards } from '@/features/honours/AdminAwards';
import { Certificates } from '@/features/honours/AdminCertificates';
import { Titles } from '@/features/honours/AdminTitles';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Masthead } from '@/shared/components/Masthead';
import { Notice } from '@/shared/components/Notice';

const SECTIONS = [
  ['achievements', 'Досягнення'],
  ['awards', 'Нагороди'],
  ['titles', 'Титули'],
  ['certificates', 'Сертифікати'],
] as const;

/** For administrators: the rules, what has been given to whom, and the diplomas. */
export function HonoursAdminPage() {
  const [tab, setTab] = useState<(typeof SECTIONS)[number][0]>('achievements');
  const recount = useAdminAction(() => unwrap(api.POST('/api/v1/admin/recount')));
  return (
    <div className="hn">
      <title>Відзнаки · Escapism</title>
      <Masthead title="Відзнаки" lead="Досягнення, нагороди, титули та сертифікати." />
      <Chips label="Розділ" items={SECTIONS} value={tab} onChange={setTab} />
      {tab === 'achievements' ? (
        <>
          <Achievements />
          <div className="grid justify-items-start gap-2">
            <Button
              look="secondary"
              busy={recount.isPending}
              onClick={() => {
                recount.mutate(undefined);
              }}
            >
              Перерахувати всіх авторів
            </Button>
            {recount.isSuccess ? (
              <Notice tone="success" title="Перерахунок запущено у фоні" />
            ) : null}
            {recount.error ? <Notice tone="error" title={recount.error.message} /> : null}
          </div>
        </>
      ) : tab === 'awards' ? (
        <Awards />
      ) : tab === 'titles' ? (
        <Titles />
      ) : (
        <Certificates />
      )}
    </div>
  );
}
