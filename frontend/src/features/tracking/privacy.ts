/** A browser that asks not to be tracked is taken at its word: nothing is reported. */
export function mayReport(): boolean {
  const asked = navigator as Navigator & { globalPrivacyControl?: boolean };
  return !asked.globalPrivacyControl && asked.doNotTrack !== '1';
}
