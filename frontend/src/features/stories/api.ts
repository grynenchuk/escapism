import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { shrinkImage } from '@/shared/lib/shrinkImage';

export type Story = components['schemas']['StoryOut'];
export type StoryText = components['schemas']['StoryText'];
export type StoryPlace = components['schemas']['StoryPlace'];
export type StoryPost = components['schemas']['StoryPost'];
export type StoryMedia = components['schemas']['StoryMedia'];
export type StoryInput = components['schemas']['StoryCreate'];

/** A story fills a phone's screen and no more; it is opened on the go, so it has to be light. */
const FOR_STORY = { light: 250 * 1024, sides: [1920, 1600, 1200, 900], webp: true };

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

/** Changes one story wherever it is shown, without asking the server for all of them again. */
export function patchStory(client: QueryClient, id: string, change: (story: Story) => Story) {
  client.setQueriesData<Story[]>({ queryKey: ['stories'] }, (stories) =>
    stories?.map((story) => (story.id === id ? change(story) : story)),
  );
}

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

/**
 * The file as it will be sent, and a photo to show before the server has it. As a data address: the site's
 * rules let pictures come only from the site itself and from the page.
 */
export async function readStoryFile(chosen: File) {
  const ready = await shrinkImage(chosen, FOR_STORY);
  const preview = await new Promise<string | null>((done) => {
    const reader = new FileReader();
    reader.onload = () => {
      done(typeof reader.result === 'string' ? reader.result : null);
    };
    reader.onerror = () => {
      done(null);
    };
    reader.readAsDataURL(ready);
  });
  return { ready, preview };
}

export function useUploadStoryFile() {
  return useMutation({
    mutationFn: (file: File) =>
      unwrap(
        api.POST('/api/v1/stories/media', {
          // The body is the file itself, not JSON.
          body: file as unknown as string,
          bodySerializer: (body) => body,
          headers: { 'Content-Type': file.type },
        }),
      ),
  });
}
