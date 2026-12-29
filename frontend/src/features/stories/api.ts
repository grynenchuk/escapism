import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { shrinkImage } from '@/shared/lib/shrinkImage';

export type Story = components['schemas']['StoryOut'];
export type StoryText = components['schemas']['StoryText'];
export type StoryMedia = components['schemas']['StoryMedia'];
export type StoryInput = components['schemas']['StoryCreate'];

const MAX_VIDEO = 15 * 1024 * 1024;

export function useStories(filters: { community?: string; author?: string } = {}, enabled = true) {
  return useQuery({
    queryKey: ['stories', filters],
    queryFn: () =>
      unwrap(api.GET('/api/v1/stories', { params: { query: { limit: 60, ...filters } } })),
    enabled,
  });
}

/**
 * A page waits for its stories so that they open together; after a failure it goes without them, for
 * good: the strip asks once more when it appears, and must not send the page back to waiting.
 */
export const awaited = (stories: ReturnType<typeof useStories>) =>
  stories.isLoading && stories.failureCount === 0 && !stories.isFetched;

/** A new story, or a change to one. */
export function useSaveStory(id?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: StoryInput) => {
      if (!id) return unwrap(api.POST('/api/v1/stories', { body }));
      // Whose a story is never changes.
      const change: Omit<StoryInput, 'community_slug'> & { community_slug?: unknown } = { ...body };
      delete change.community_slug;
      return unwrap(
        api.PATCH('/api/v1/stories/{story_id}', {
          params: { path: { story_id: id } },
          body: change,
        }),
      );
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['stories'] }),
  });
}

export function useUploadStoryFile() {
  return useMutation({
    mutationFn: async (chosen: File) => {
      const video = chosen.type.startsWith('video/');
      if (video && chosen.size > MAX_VIDEO) throw new Error('Відео має бути до 15 МБ.');
      const file = video ? chosen : await shrinkImage(chosen);
      return unwrap(
        api.POST('/api/v1/stories/media', {
          // The body is the file itself, not JSON.
          body: file as unknown as string,
          bodySerializer: (body) => body,
          headers: { 'Content-Type': file.type },
        }),
      );
    },
  });
}
