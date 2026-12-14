
/**
 * Where a signed-in person lands: always "Головна" (/reader), the same page the logo and the first tab
 * open. Role workspaces are reached from the rail and the "Ще" sheet, not by surprise after sign-in.
 */
export function homeFor(): string {
  return '/reader';
}
