import { useCallback, useEffect, useRef, useState } from 'react';

/** The longest voice message, in seconds; the server takes no more. */
export const MOST_SECONDS = 5 * 60;

// AAC plays everywhere; the rest is for browsers that cannot record it.
const FORMATS = [
  'audio/mp4;codecs=mp4a.40.2',
  'audio/webm;codecs=opus',
  'audio/ogg;codecs=opus',
  'audio/mp4',
];

export interface Recording {
  file: File;
  seconds: number;
}

/** Records from the microphone. The result is kept until `discard`, so a failed send loses nothing. */
export function useVoiceRecorder() {
  const [active, setActive] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const result = useRef<Promise<Recording> | null>(null);
  const asked = useRef(0);

  const discard = useCallback(() => {
    // A permission still being asked for is no longer wanted.
    asked.current += 1;
    const current = recorder.current;
    if (current && current.state !== 'inactive') current.stop();
    recorder.current = null;
    result.current = null;
    setActive(false);
    setSeconds(0);
  }, []);

  useEffect(() => discard, [discard]);

  const start = async () => {
    setError('');
    const devices = navigator.mediaDevices as MediaDevices | undefined;
    if (!devices || typeof MediaRecorder === 'undefined') {
      setError('Тут не вдасться записати голос: потрібен сучасний браузер і захищене зʼєднання.');
      return;
    }
    const turn = (asked.current += 1);
    let stream: MediaStream;
    try {
      stream = await devices.getUserMedia({ audio: true });
    } catch {
      setError('Немає доступу до мікрофона. Дозволь його в налаштуваннях браузера.');
      return;
    }
    const release = () => {
      stream.getTracks().forEach((track) => {
        track.stop();
      });
    };
    if (turn !== asked.current) {
      release();
      return;
    }
    const format = FORMATS.find((item) => MediaRecorder.isTypeSupported(item));
    const made = new MediaRecorder(stream, {
      audioBitsPerSecond: 48_000,
      ...(format ? { mimeType: format } : {}),
    });
    const parts: Blob[] = [];
    const began = Date.now();
    const passed = () => Math.round((Date.now() - began) / 1000);
    const timer = window.setInterval(() => {
      setSeconds(Math.min(passed(), MOST_SECONDS));
      if (passed() >= MOST_SECONDS && made.state !== 'inactive') made.stop();
    }, 250);
    made.ondataavailable = (event) => {
      parts.push(event.data);
    };
    result.current = new Promise((done) => {
      made.onstop = () => {
        window.clearInterval(timer);
        release();
        const type = (made.mimeType || format || 'audio/webm').split(';')[0] ?? 'audio/webm';
        done({
          file: new File(parts, 'voice', { type }),
          seconds: Math.min(Math.max(passed(), 1), MOST_SECONDS),
        });
      };
    });
    made.start();
    recorder.current = made;
    setSeconds(0);
    setActive(true);
  };

  /** Stops the recording, if it still runs, and gives it. */
  const finish = () => {
    const current = recorder.current;
    if (current && current.state !== 'inactive') current.stop();
    return result.current;
  };

  return { active, seconds, error, start, finish, discard };
}
