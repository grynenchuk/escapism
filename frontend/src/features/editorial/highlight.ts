/** Where the quoted lines stand in the text, even when marks split them into several pieces. */
export function findQuote(root: Node, quote: string): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  // Spaces and line breaks differ between what was selected and what the page holds, so both lose them.
  let flat = '';
  const places: { node: Node; offset: number }[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    for (let offset = 0; offset < text.length; offset += 1) {
      const char = text.charAt(offset);
      if (/\s/.test(char)) continue;
      flat += char;
      places.push({ node, offset });
    }
  }
  const wanted = quote.replace(/\s/g, '');
  const start = wanted ? flat.indexOf(wanted) : -1;
  const from = places[start];
  const to = places[start + wanted.length - 1];
  if (start < 0 || !from || !to) return null;
  const range = document.createRange();
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset + 1);
  return range;
}
