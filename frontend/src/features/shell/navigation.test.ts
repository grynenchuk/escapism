import { describe, expect, it } from 'vitest';

import type { Me } from '@/features/auth/session';

import { inSections, isActive, isStandalone, NAVIGATION, navigationFor } from './navigation';

const item = (id: string) => {
  const found = NAVIGATION.find((entry) => entry.id === id);
  if (!found) throw new Error(id);
  return found;
};
const person = (permissions: string[]) => ({ permissions }) as unknown as Me;

describe('navigation', () => {
  it('marks a section active on whole path segments only', () => {
    expect(isActive(item('write'), '/author/works/1')).toBe(true);
    expect(isActive(item('write'), '/authors/lesia')).toBe(false);
    expect(isActive(item('read'), '/authors/lesia')).toBe(true);
    expect(isActive(item('read'), '/works/x/chapters/2')).toBe(true);
    expect(isActive(item('home'), '/reader/x')).toBe(false);
    expect(isActive(item('discussions'), '/posts/1')).toBe(true);
  });

  it('lights one place only on the own page', () => {
    const me = { ...person([]), slug: 'lesia' };
    expect(isActive(item('profile'), '/authors/lesia', me)).toBe(true);
    expect(isActive(item('read'), '/authors/lesia', me)).toBe(false);
    expect(isActive(item('read'), '/authors/ostap', me)).toBe(true);
  });

  it('shows each person only what they may open', () => {
    const reader = navigationFor(person([]));
    expect(reader.tabs.map((entry) => entry.id)).toEqual([
      'home',
      'read',
      'write',
      'duels',
      'messages',
    ]);
    expect(reader.workspaces).toHaveLength(0);
    const admin = navigationFor(person(['work.create', 'analytics.view']));
    expect(admin.tabs.map((entry) => entry.id)).toEqual([
      'home',
      'read',
      'write',
      'duels',
      'messages',
    ]);
    expect(admin.more.map((entry) => entry.id)).toEqual([
      'chat',
      'notifications',
      'shelf',
      'activity',
      'discover',
      'top-authors',
      'discussions',
      'community',
      'people',
      'events',
      'contests',
      'rewards',
      'wheel',
      'letters',
      'shop',
      'auction',
      'premium',
      'administration',
      'rules',
      'socials',
      'support',
      'suggest',
      'complaint',
      'profile',
      'achievements',
      'wallet',
      'appearance',
      'account',
    ]);
  });

  it('keeps duels and talking at the top and puts every other section into one titled part', () => {
    const { primary } = navigationFor(person([]));
    const { top, sections } = inSections(primary);
    expect(top.map((entry) => entry.id)).toEqual([
      'home',
      'read',
      'write',
      'duels',
      'messages',
      'chat',
      'notifications',
    ]);
    expect(sections.map((section) => section.title)).toEqual([
      'Для читання',
      'Спільнота',
      'Дозвілля й магазин',
    ]);
    expect(top.length + sections.flatMap((section) => section.items).length).toBe(primary.length);
  });

  it('keeps sign-in flows out of the app frame', () => {
    expect(isStandalone('/verify-email')).toBe(true);
    expect(isStandalone('/reader')).toBe(false);
  });
});
