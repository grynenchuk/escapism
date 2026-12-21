import { ImageSlot } from '@/shared/components/ImageSlot';
import { Notice } from '@/shared/components/Notice';

import { imageUrl, useDeleteImage, useUploadImage } from './api';
import type { EventImage, EventItem } from './types';

const KINDS: { kind: EventImage['kind']; title: string; action: string; alt: string }[] = [
  { kind: 'cover', title: 'Обкладинка', action: 'Додати обкладинку', alt: 'Обкладинка' },
  { kind: 'gallery', title: 'Галерея', action: 'Додати фото', alt: 'Фото' },
];

/** The cover and the gallery of an event that already exists. */
export function EventImages({ event }: { event: EventItem }) {
  const upload = useUploadImage(event.slug);
  const remove = useDeleteImage(event.slug);
  return (
    <div className="grid gap-6">
      {KINDS.map(({ kind, ...labels }) => (
        <ImageSlot
          key={kind}
          {...labels}
          multiple={kind === 'gallery'}
          images={event.images
            .filter((image) => image.kind === kind)
            .sort((a, b) => a.position - b.position)
            .map((image) => ({ id: image.id, url: imageUrl(event.slug, image.id) }))}
          onUpload={(file) => upload.mutateAsync({ file, kind })}
          onRemove={(id) => {
            remove.mutate(id);
          }}
          removing={remove.isPending}
        />
      ))}
      {remove.isError ? <Notice tone="error" title={remove.error.message} /> : null}
    </div>
  );
}
