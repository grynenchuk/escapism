/** What the server calls a work left without a name. */
const UNTITLED = 'Без назви';

/** The name the writer gave: empty when there is none, so the field does not hold the stand-in. */
export const ownTitle = (title: string) => (title === UNTITLED ? '' : title);
