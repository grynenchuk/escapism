/** The address of a post or a work inside a message, whole or cut off at the end of an excerpt. */
const ADDRESS = /https?:\/\/[^\s/]+\/(posts\/[0-9a-f-]*|works\/[a-z0-9-]*)(?![\w/])/gi;

/** The words of a message whose post or work is shown as a card: its address says nothing more. */
export function withoutPost(body: string, path: string): string {
  let gone = false;
  return body
    .replace(ADDRESS, (address) => {
      if (gone || !address.toLowerCase().endsWith(path)) return address;
      gone = true;
      return '';
    })
    .trim();
}

/** A message told in one line: the address of a post reads as a word. */
export const inLine = (text: string) =>
  text.replace(ADDRESS, (_, what: string) => (what.startsWith('works') ? '❧ твір' : '❧ допис'));
