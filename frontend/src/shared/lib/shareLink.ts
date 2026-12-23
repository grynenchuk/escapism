/**
 * The system share sheet on touch screens, the clipboard everywhere else: on desktop the sheet often
 * fails to open at all. Resolves to true only when the address was copied, so the button can say so.
 */
export async function shareLink(url: string, title?: string): Promise<boolean> {
  if (matchMedia('(pointer: coarse)').matches && typeof navigator.share === 'function') {
    try {
      await navigator.share(title ? { title, url } : { url });
      return false;
    } catch (error) {
      // Closing the sheet is a choice; any other failure falls through to copying.
      if (error instanceof DOMException && error.name === 'AbortError') return false;
    }
  }
  return copyText(url);
}

async function copyText(text: string): Promise<boolean> {
  // The clipboard is missing when the site is opened over plain HTTP, say from a phone on the network.
  const clipboard = navigator.clipboard as Clipboard | undefined;
  if (clipboard) {
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      /* Refused: try the old way. */
    }
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  // Inside an open modal dialog, if any: nothing outside it can take the selection.
  (document.querySelector('dialog[open]') ?? document.body).append(field);
  field.select();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- the only way left without a clipboard
  const copied = document.execCommand('copy');
  field.remove();
  return copied;
}
