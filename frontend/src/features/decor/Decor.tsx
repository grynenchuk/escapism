import './decor.css';

import { useLocation } from 'react-router';

import { usePrefersReducedMotion } from '@/shared/motion';

import { useDecor } from './api';
import { Garland } from './Garland';
import { Snow } from './Snow';
import { Strand, Thread } from './Thread';

/*
 * Seasonal decorations, turned on in the administration. They add a mood and never ask for attention:
 * nothing here can be pressed, moves the page or is read aloud. A new effect is described in
 * backend/app/modules/decor/schemas.py, drawn here, and given its settings in pages/admin/DecorPage.tsx.
 */

/** Where people read, write and talk nothing moves over the text. */
const QUIET = /^\/(works|author|messages|chat|communities\/[^/]+\/chat)(\/|$)/;

/** Effects over the whole page. */
export function PageDecor() {
  const snow = useDecor().data?.snow;
  const { pathname } = useLocation();
  const still = usePrefersReducedMotion();
  if (!snow?.on || still || QUIET.test(pathname)) return null;
  return <Snow amount={snow.amount} />;
}

/** Effects of the site's name. Goes inside the element that holds the name and nothing else. */
export function NameDecor() {
  const garland = useDecor().data?.garland;
  return garland?.on ? <Garland /> : null;
}

/** The wire from the name to the end of the header. Goes last inside the positioned header. */
export function HeaderDecor() {
  const garland = useDecor().data?.garland;
  return garland?.on ? <Thread tone={garland.tone} /> : null;
}

/** A piece of the wire at the top of the personal menu. */
export function MenuDecor() {
  const garland = useDecor().data?.garland;
  return garland?.on ? <Strand tone={garland.tone} /> : null;
}
