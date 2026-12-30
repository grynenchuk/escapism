import '@/styles/leaf.css';
import './voice-card.css';

import { Check, FileAudio, Mic, X } from 'lucide-react';
import { useState } from 'react';

import { duration } from '@/features/inbox/Attachment';
import { MOST_SECONDS, type Recording, useVoiceRecorder } from '@/features/inbox/useVoiceRecorder';
import { readSound } from '@/shared/lib/wave';

import { useDeleteMedia, useUploadMedia } from './social';
import { type PostVoice, VoiceCard, VoiceReeds } from './VoiceCard';

const MOST_BYTES = 5 * 1024 * 1024;
/** What browsers call the kinds the server takes. */
const KINDS: Record<string, string> = {
  'audio/mpeg': 'audio/mpeg',
  'audio/mp3': 'audio/mpeg',
  'audio/mp4': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/x-m4a': 'audio/mp4',
  'audio/ogg': 'audio/ogg',
  'audio/webm': 'audio/webm',
};

async function fromFile(file: File): Promise<Recording> {
  const type = KINDS[file.type];
  if (!type) throw new Error('Підходять записи MP3, M4A, OGG або WebM.');
  if (file.size > MOST_BYTES) throw new Error('Запис завеликий: до 5 МБ.');
  const { seconds, wave } = await readSound(file).catch(() => {
    throw new Error('Цей запис не вдалося прочитати.');
  });
  if (seconds > MOST_SECONDS) throw new Error('Запис задовгий: до 5 хвилин.');
  return { file: new File([file], 'voice', { type }), seconds: Math.max(seconds, 1), wave };
}

/** Reading a post aloud: recording it here or taking a recording from a file, then hearing it as it will be. */
export function VoiceMaker({
  voice,
  author,
  onChange,
  onBusy,
  onClose,
}: {
  voice: PostVoice | null;
  author: string;
  onChange: (voice: PostVoice | null) => void;
  /** While something is being recorded or uploaded, the post has to wait. */
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const recorder = useVoiceRecorder({ listening: true });
  const upload = useUploadMedia();
  const drop = useDeleteMedia();
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState('');

  const keep = async (make: () => Promise<Recording | null>) => {
    setProblem('');
    setWorking(true);
    onBusy(true);
    try {
      const made = await make();
      if (!made) return;
      const { id, url } = await upload.mutateAsync(made.file);
      onChange({ id, url, seconds: made.seconds, wave: made.wave, caption: '' });
      recorder.discard();
    } catch (error) {
      // The recording is still here: «Готово» sends it again.
      setProblem(error instanceof Error ? error.message : 'Запис не прийнято.');
    } finally {
      setWorking(false);
      onBusy(false);
    }
  };
  const close = () => {
    recorder.discard();
    onBusy(false);
    if (voice) drop.mutate(voice.id);
    onChange(null);
    onClose();
  };

  if (voice)
    return (
      <div className="vc-made">
        <VoiceCard voice={voice} author={author} />
        <button type="button" className="vc-close" aria-label="Прибрати голос" onClick={close}>
          <X aria-hidden="true" size={20} />
        </button>
        <input
          className="vc-caption"
          aria-label="Назва запису"
          placeholder="Як назвати це читання? (необовʼязково)"
          maxLength={80}
          value={voice.caption}
          onChange={(event) => {
            onChange({ ...voice, caption: event.target.value });
          }}
        />
      </div>
    );
  return (
    <div className="vc vc-make" role="group" aria-label="Голос до допису">
      <button type="button" className="vc-close" aria-label="Без голосу" onClick={close}>
        <X aria-hidden="true" size={20} />
      </button>
      {recorder.active ? (
        <>
          <strong>Слухаю…</strong>
          <VoiceReeds levels={recorder.levels} />
          <div className="vc-row">
            <button
              type="button"
              className="vc-start"
              aria-label="Готово"
              disabled={working}
              onClick={() => void keep(async () => recorder.finish())}
            >
              <Check aria-hidden="true" />
            </button>
            <span role="status">
              {working
                ? 'Зберігаємо…'
                : `${duration(recorder.seconds)} з ${duration(MOST_SECONDS)}`}
            </span>
          </div>
        </>
      ) : (
        <>
          <strong>Прочитай уголос</strong>
          <p>Вірш, думку чи лист. До пʼяти хвилин, а перед публікацією можна послухати.</p>
          <div className="vc-row">
            <button
              type="button"
              className="vc-start"
              aria-label="Почати запис"
              disabled={working}
              onClick={() => {
                setProblem('');
                onBusy(true);
                void recorder.start().then((begun) => {
                  if (!begun) onBusy(false);
                });
              }}
            >
              <Mic aria-hidden="true" />
            </button>
            <label className="vc-plain">
              <FileAudio aria-hidden="true" size={18} />
              {working ? 'Завантажуємо…' : 'Взяти з файлу'}
              <input
                type="file"
                className="sr-only"
                accept="audio/*,.m4a,.mp3"
                disabled={working}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) void keep(() => fromFile(file));
                }}
              />
            </label>
          </div>
        </>
      )}
      {problem || recorder.error ? (
        <p className="vc-failed" role="alert">
          {problem || recorder.error}
        </p>
      ) : null}
    </div>
  );
}
