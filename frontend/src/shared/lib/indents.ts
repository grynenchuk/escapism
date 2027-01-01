/** Drops empty lines at the start and spaces at the end; the indent of the first line stays. */
export const keepIndents = (text: string) => text.replace(/^(?:[^\S\n]*\n)+/, '').trimEnd();
