// Runs before the application, so a dark page never flashes white. The key is shared with src/shared/theme.
try {
  const saved = localStorage.getItem('escapism-theme');
  if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
} catch {
  // Storage is blocked: the system theme applies.
}
