import { ImagePlus, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { IMAGE_TYPES, shrinkImage } from '@/shared/lib/shrinkImage';

import { Button } from './Button';
import { Notice } from './Notice';

/** One place for pictures: those there are, a way to add more and to take them away. */
export function ImageSlot({
  title,
  action,
  alt,
  images,
  multiple = false,
  onUpload,
  onRemove,
  removing,
}: {
  title: string;
  action: string;
  alt: string;
  images: { id: string; url: string }[];
  multiple?: boolean;
  onUpload: (file: File) => Promise<unknown>;
  onRemove: (id: string) => void;
  removing: boolean;
}) {
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const send = async (files: File[]) => {
    setProblem(null);
    setSending(true);
    try {
      // One at a time, so a gallery keeps the order in which the pictures were picked.
      for (const file of files) await onUpload(await shrinkImage(file));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Зображення не прийнято.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section aria-label={title} className="grid gap-3">
      <h2 className="text-heading">{title}</h2>
      {images.length ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,11rem),1fr))] gap-3">
          {images.map((image, at) => (
            <li key={image.id} className="grid gap-1">
              <img
                src={image.url}
                alt={`${alt} ${String(at + 1)}`}
                className="aspect-video w-full rounded-sm object-cover"
              />
              <Button
                look="quiet"
                disabled={removing}
                aria-label={`Прибрати: ${alt.toLowerCase()} ${String(at + 1)}`}
                onClick={() => {
                  onRemove(image.id);
                }}
              >
                <Trash2 aria-hidden="true" size={16} /> Прибрати
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 justify-self-start rounded-sm border border-field px-5 py-2 font-medium focus-within:outline-2 focus-within:outline-margin hover:bg-raised">
        <ImagePlus aria-hidden="true" size={16} />
        {action}
        <input
          type="file"
          className="sr-only"
          accept={IMAGE_TYPES.join(',')}
          multiple={multiple}
          disabled={sending}
          onChange={(change) => {
            const files = [...(change.target.files ?? [])];
            // The same file can be picked again after a failure.
            change.target.value = '';
            void send(files);
          }}
        />
      </label>
      {sending ? <Notice title="Завантажуємо зображення…" /> : null}
      {problem ? <Notice tone="error" title={problem} /> : null}
    </section>
  );
}
