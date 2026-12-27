// Runs before the application, so a dark page never flashes white. The keys are shared with
// src/shared/theme and src/features/economy/look.ts.

// The page stays covered until the application has drawn it (src/app/boot.ts). If the application
// never starts, the text from the server is uncovered instead.
document.documentElement.dataset.booting = '';
setTimeout(() => {
  delete document.documentElement.dataset.booting;
}, 8000);

try {
  const saved = localStorage.getItem('escapism-theme');
  if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;
  // What the person wears from the shop: colours and fonts as variables, the style as marks.
  const look = JSON.parse(localStorage.getItem('escapism-look') || 'null');
  if (look) {
    if (look.mode === 'light' || look.mode === 'dark')
      document.documentElement.dataset.theme = look.mode;
    for (const [name, value] of Object.entries(look.variables || {}))
      if (name.startsWith('--')) document.documentElement.style.setProperty(name, value);
    for (const [name, value] of Object.entries(look.marks || {}))
      if (['style', 'title', 'font', 'second', 'backdrop'].includes(name))
        document.documentElement.dataset[name] = value;
  }
} catch {
  // Storage is blocked: the system theme applies.
}
