import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter } from 'react-router';
import { beforeEach, expect, it } from 'vitest';

import { NAVIGATION } from './navigation';
import { NavSections } from './NavSections';
import { useClosedSections } from './useClosedSections';

const items = NAVIGATION.filter((item) => item.group === 'primary');

function Menu() {
  const [closed, toggle] = useClosedSections();
  return (
    <NavSections items={items} me={null} closed={closed} onToggle={toggle}>
      {(item) => (
        <Link key={item.id} to={item.to}>
          {item.label}
        </Link>
      )}
    </NavSections>
  );
}

const show = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Menu />
    </MemoryRouter>,
  );

beforeEach(() => {
  localStorage.clear();
});

it('folds a part and remembers it', async () => {
  const first = show('/reader');
  expect(screen.getByRole('link', { name: 'Конкурси' })).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Магазин' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Спільнота' }));
  expect(screen.queryByRole('link', { name: 'Конкурси' })).toBeNull();
  first.unmount();

  show('/reader');
  expect(screen.queryByRole('link', { name: 'Конкурси' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Спільнота' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});

it('keeps the part with the open page unfolded', () => {
  show('/shop');
  expect(screen.getByRole('link', { name: 'Магазин' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Дозвілля й магазин' })).toBeNull();
});
