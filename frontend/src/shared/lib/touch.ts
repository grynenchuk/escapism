/** A finger is the pointer: a field focused by the page itself would throw the keyboard over it. */
export const touchScreen = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
