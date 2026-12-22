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
import { Guide, type GuideItem } from '@/shared/components/Guide';
import { Masthead } from '@/shared/components/Masthead';
import { Notice } from '@/shared/components/Notice';

const SECTIONS = [
  ['achievements', 'Досягнення'],
  ['awards', 'Нагороди'],
  ['titles', 'Титули'],
  ['certificates', 'Сертифікати'],
] as const;

type Section = (typeof SECTIONS)[number][0];

const GUIDES: Record<Section, GuideItem[]> = {
  achievements: [
    {
      title: 'Що це',
      text: 'Досягнення — це правило. Коли автор набирає потрібну кількість (творів, перемог тощо), воно видається саме, а людина отримує сповіщення.',
    },
    {
      title: 'Створити чи змінити',
      text: 'Нове правило — у формі «Нове досягнення». Наявне міняє кнопка «Редагувати», а «Вимкнути» зупиняє нові видачі.',
    },
    {
      title: 'Виправити помилку',
      text: 'У блоці «Виправлення для автора» можна відкликати досягнення або порахувати заслуги людини заново.',
    },
  ],
  awards: [
    {
      title: 'Що це',
      text: 'Нагорода присуджується вручну конкретному автору за конкурс чи внесок. Людина отримує сповіщення.',
    },
    {
      title: 'Диплом',
      text: 'З позначкою «Видати сертифікат» разом із нагородою зʼявиться диплом із номером, який можна перевірити за посиланням.',
    },
    {
      title: 'Відкликати',
      text: 'Кнопка «Відкликати» у списку запитає причину. Нагорода лишиться в історії з позначкою.',
    },
  ],
  titles: [
    {
      title: 'Три види',
      text: 'Ранг видається сам, коли виконані умови. Почесний титул і статус ви даєте вручну.',
    },
    {
      title: 'Спершу створити',
      text: 'Заведіть титул у формі «Новий титул», потім видайте його людині у формі «Видати титул».',
    },
    {
      title: 'Відкликати',
      text: 'У списку «Кому видано». Людина отримає сповіщення з причиною.',
    },
  ],
  certificates: [
    {
      title: 'Звідки беруться',
      text: 'Разом із нагородою або вручну за вже отримане досягнення.',
    },
    {
      title: 'Перевидати чи відкликати',
      text: 'Перевидання дає новий номер з нинішнім текстом шаблону, старий лишається в історії. Відкликаний диплом перестає бути чинним.',
    },
    {
      title: 'Шаблони',
      text: 'Заголовок, підпис і колір для кожного виду дипломів — унизу сторінки.',
    },
  ],
};

/** For administrators: the rules, what has been given to whom, and the diplomas. */
export function HonoursAdminPage() {
  const [tab, setTab] = useState<Section>('achievements');
  const recount = useAdminAction(() => unwrap(api.POST('/api/v1/admin/recount')));
  return (
    <div className="hn">
      <title>Відзнаки · Escapism</title>
      <Masthead title="Відзнаки" lead="Досягнення, нагороди, титули та сертифікати." />
      <Chips label="Розділ" items={SECTIONS} value={tab} onChange={setTab} />
      <Guide key={tab} items={GUIDES[tab]} />
      {tab === 'achievements' ? (
        <>
          <Achievements />
          <div className="grid justify-items-start gap-2">
            <p className="hn-quiet m-0">
              Після зміни правил перевірте всіх авторів: кожен отримає те, що вже заслужив.
            </p>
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
