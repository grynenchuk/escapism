import { Link } from 'react-router';

import { Guide, type GuideItem } from '@/shared/components/Guide';

const GUIDE: GuideItem[] = [
  {
    title: 'Де проголосувати',
    text: (
      <>
        Відкрий <Link to="/contests?show=voting">конкурси, де триває голосування</Link>, прочитай
        вірші й познач 1, 2 і 3 місця. Вірші відкриваються, коли закінчиться прийом. Потрібна
        підтверджена пошта, бюлетень один і остаточний.
      </>
    ),
  },
  {
    title: 'Як узяти участь',
    text: (
      <>
        Обери <Link to="/contests?show=submissions">конкурс, що приймає вірші</Link>, і натисни
        «Додати вірш». Змінити чи забрати його можна до кінця прийому.
      </>
    ),
  },
  {
    title: 'Хто судить',
    text: 'Залежно від конкурсу: читачі голосуванням, журі за критеріями або разом — журі 70% і читачі 30%.',
  },
  {
    title: 'Чиї це конкурси',
    text: 'Усі конкурси спільні для всієї платформи. Створити свій може кожен із публічним профілем, і тоді ти його куратор.',
  },
];

/** What a newcomer asks about contests, closed until asked for. */
export function ContestGuide() {
  return <Guide items={GUIDE} folded />;
}
