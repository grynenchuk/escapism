import './search-field.css';

import { Search, X } from 'lucide-react';
import { type Ref, useId, useImperativeHandle, useRef } from 'react';

/**
 * The one search field of the site: the icon, the text, a button that empties it, and nothing that
 * differs from page to page. Wrap it in a `<form role="search">` where Enter has to do something.
 */
export function SearchField({
  label,
  value,
  onChange,
  placeholder,
  name,
  hint,
  className,
  ref,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  name?: string;
  /** A keyboard shortcut, shown while the field is empty. */
  hint?: string;
  className?: string;
  ref?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current as HTMLInputElement, []);

  return (
    <div className={className ? `search-field ${className}` : 'search-field'}>
      <Search className="search-field-icon" aria-hidden="true" size={18} />
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <input
        ref={input}
        id={id}
        name={name}
        className="search-field-input"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        placeholder={placeholder}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {value ? (
        <button
          type="button"
          className="search-field-clear"
          aria-label="Очистити пошук"
          onClick={() => {
            onChange('');
            input.current?.focus();
          }}
        >
          <X aria-hidden="true" size={17} />
        </button>
      ) : hint ? (
        <kbd className="search-field-hint" aria-hidden="true">
          {hint}
        </kbd>
      ) : null}
    </div>
  );
}
