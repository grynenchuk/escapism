/** Into how many parts a recording is drawn; the server takes from 16 to 64. */
const PARTS = 48;

/** How loud a recording is from its beginning to its end, a digit for each part, against its loudest. */
export function waveOf(levels: ArrayLike<number>): string {
  const parts = Array.from({ length: PARTS }, (_, part) => {
    const from = Math.floor((part * levels.length) / PARTS);
    const to = Math.max(from + 1, Math.floor(((part + 1) * levels.length) / PARTS));
    let most = 0;
    for (let at = from; at < to; at += 1) most = Math.max(most, Math.abs(levels[at] ?? 0));
    return most;
  });
  const top = Math.max(...parts);
  return parts.map((level) => String(top ? Math.round((level / top) * 9) : 0)).join('');
}

/** The length and the shape of a recording someone has as a file. */
export async function readSound(file: File): Promise<{ seconds: number; wave: string }> {
  const context = new AudioContext();
  try {
    const sound = await context.decodeAudioData(await file.arrayBuffer());
    return { seconds: Math.ceil(sound.duration), wave: waveOf(sound.getChannelData(0)) };
  } finally {
    void context.close();
  }
}
