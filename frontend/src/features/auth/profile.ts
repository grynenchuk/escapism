import { useMutation, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { shrinkImage } from '@/shared/lib/shrinkImage';

import { type Me, ME } from './session';

type AuthorPage = components['schemas']['AuthorPage'];

/** What was saved shows at once in the header and on the person's own page. */
function useSaved() {
  const client = useQueryClient();
  return (updated: Me) => {
    const before = client.getQueryData<Me | null>(ME);
    client.setQueryData(ME, updated);
    const page = before && client.getQueryData<AuthorPage>(['author', before.slug]);
    if (page) {
      const { photo = '', ...worn } = page.appearance;
      const now = updated.appearance['photo'] ?? '';
      client.setQueryData<AuthorPage>(['author', updated.slug], {
        ...page,
        alias: updated.alias,
        slug: updated.slug,
        bio: updated.bio,
        social_url: updated.social_url,
        appearance: photo === now ? page.appearance : { ...worn, ...(now ? { photo: now } : {}) },
      });
    }
    void client.invalidateQueries({ queryKey: ['author'] });
  };
}

/** Saves the given fields of one's profile; the rest stay as they are. */
export function useSaveProfile() {
  const saved = useSaved();
  return useMutation({
    mutationFn: (body: components['schemas']['ProfileChange']) =>
      unwrap(api.PATCH('/api/v1/me', { body })),
    onSuccess: saved,
  });
}

/** A face is never shown large: a light file is sent sooner, also over a phone's connection. */
const FACE = { light: 150 * 1024, sides: [800, 600], webp: true };

/** A new photo, or none. */
export function useSavePhoto() {
  const saved = useSaved();
  return useMutation({
    mutationFn: async (file: File | null) => {
      if (!file) return unwrap(api.DELETE('/api/v1/me/photo'));
      const picture = await shrinkImage(file, FACE);
      return unwrap(
        api.PUT('/api/v1/me/photo', {
          body: picture as unknown as string,
          bodySerializer: (body: unknown) => body as BodyInit,
          headers: { 'Content-Type': picture.type },
        }),
      );
    },
    onSuccess: saved,
  });
}
