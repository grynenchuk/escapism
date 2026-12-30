import type { Story } from './api';

const asked = new Set<string>();
// Kept so that the browser does not drop the clip before it has begun to load.
let clip: HTMLVideoElement | null = null;

/**
 * Brings the picture of a story before it is opened, so that it is there at once. The browser keeps it;
 * the viewer then asks for the same address. Not for those who asked their browser to save traffic.
 */
export function warm(story: Story | undefined, priority: 'high' | 'low' = 'high') {
  const media = story?.media;
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (!media || asked.has(media.id) || connection?.saveData) return;
  asked.add(media.id);
  if (media.content_type.startsWith('image/')) {
    const photo = new Image();
    photo.fetchPriority = priority;
    photo.onerror = () => {
      asked.delete(media.id);
    };
    photo.src = media.url;
  } else if (priority === 'high') {
    clip = document.createElement('video');
    clip.preload = 'auto';
    clip.muted = true;
    clip.src = media.url;
  } else asked.delete(media.id);
}
