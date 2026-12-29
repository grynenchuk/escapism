/*
 * Marks the page while it is walked by keyboard. On a touch screen the focus rings show only then: a
 * script that moves the focus (a window opening, a jump to a message) would otherwise leave a box around
 * things nobody pressed Tab to reach.
 */
export function watchKeys(root: HTMLElement = document.documentElement) {
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Tab' || event.key.startsWith('Arrow')) root.dataset.keys = '';
    },
    true,
  );
  document.addEventListener(
    'pointerdown',
    () => {
      delete root.dataset.keys;
    },
    true,
  );
}
