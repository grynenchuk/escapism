import { ChevronDown } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { useLocation } from 'react-router';

import type { Me } from '@/features/auth/session';

import { inSections, isActive, type NavItem, type SectionId } from './navigation';

/**
 * The everyday sections: the most used ones first, then titled parts that fold. The part with the
 * open page is always unfolded, so a person sees where they are.
 */
export function NavSections({
  items,
  me,
  closed,
  onToggle,
  children,
}: {
  items: NavItem[];
  me: Me | null | undefined;
  closed: SectionId[];
  onToggle: (id: SectionId) => void;
  /** Draws one link the way its menu does. */
  children: (item: NavItem) => ReactNode;
}) {
  const { pathname } = useLocation();
  const base = useId();
  const { top, sections } = inSections(items);
  return (
    <>
      {top.map(children)}
      {sections.map((section) => {
        const here = section.items.some((item) => isActive(item, pathname, me));
        const open = here || !closed.includes(section.id);
        const title = `${base}-${section.id}`;
        return (
          <div key={section.id} role="group" aria-labelledby={title} className="shell-section">
            {here ? (
              <p id={title} className="shell-section-title">
                {section.title}
              </p>
            ) : (
              <button
                type="button"
                id={title}
                className="shell-section-title"
                aria-expanded={open}
                onClick={() => {
                  onToggle(section.id);
                }}
              >
                {section.title}
                <ChevronDown aria-hidden="true" size={16} />
              </button>
            )}
            {open ? section.items.map(children) : null}
          </div>
        );
      })}
    </>
  );
}
