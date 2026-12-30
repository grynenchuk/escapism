import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Mic } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { PostVoice } from '@/features/social/VoiceCard';
import { VoiceMaker } from '@/features/social/VoiceMaker';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Notice } from '@/shared/components/Notice';

type WorkDraft = components['schemas']['WorkDraft'];

/** How long the name of a recording waits for the next letter. */
const PAUSE = 900;

/** The author reading the work aloud. Kept at once, like the cover, apart from the text. */
export function WorkVoice({
  work,
  author,
  onBusy,
}: {
  work: WorkDraft;
  author: string;
  /** While something is being recorded or sent, publishing has to wait. */
  onBusy: (busy: boolean) => void;
}) {
  const client = useQueryClient();
  const [voice, setVoice] = useState<PostVoice | null>(work.voice);
  const [open, setOpen] = useState(work.voice !== null);
  const params = { path: { work_id: work.id } };
  const keep = useMutation({
    // One after another: a name typed last must not be overtaken.
    scope: { id: `work-voice-${work.id}` },
    mutationFn: (next: PostVoice | null) =>
      unwrap(
        next
          ? api.PUT('/api/v1/manage/works/{work_id}/voice', {
              params,
              body: {
                media_id: next.id,
                seconds: next.seconds,
                wave: next.wave,
                caption: next.caption,
              },
            })
          : api.DELETE('/api/v1/manage/works/{work_id}/voice', { params }),
      ),
    onSuccess: (updated) => {
      client.setQueryData(['my-work', work.id], updated);
      void client.invalidateQueries({ queryKey: ['work', updated.slug] });
    },
  });
  const { mutate } = keep;

  const waiting = useRef<{ timer: number; voice: PostVoice } | null>(null);
  const change = (next: PostVoice | null) => {
    if (waiting.current) window.clearTimeout(waiting.current.timer);
    waiting.current = null;
    setVoice(next);
    if (next && next.id === voice?.id) {
      const timer = window.setTimeout(() => {
        waiting.current = null;
        mutate(next);
      }, PAUSE);
      waiting.current = { timer, voice: next };
    } else if (next || voice) mutate(next);
  };
  // Leaving the page within the pause does not lose the name.
  useEffect(
    () => () => {
      if (!waiting.current) return;
      window.clearTimeout(waiting.current.timer);
      mutate(waiting.current.voice);
    },
    [mutate],
  );

  return (
    <div id="work-voice" className="draft-voice" tabIndex={-1}>
      {open ? (
        <VoiceMaker
          voice={voice}
          author={author}
          onChange={change}
          onBusy={onBusy}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : (
        <button
          type="button"
          className="draft-voice-add"
          onClick={() => {
            setOpen(true);
          }}
        >
          <Mic aria-hidden="true" size={17} /> Додати голос
        </button>
      )}
      {keep.isError ? (
        <Notice tone="error" title={keep.error.message}>
          <button
            type="button"
            className="feed-ghost"
            onClick={() => {
              mutate(voice);
            }}
          >
            Ще раз
          </button>
        </Notice>
      ) : null}
    </div>
  );
}
