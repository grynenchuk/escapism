/** A row of choices where one is shown at a time, so nothing waits at the bottom of a long page. */
export function Tabs<Id extends string>({
  label,
  tabs,
  value,
  onChange,
}: {
  label: string;
  tabs: readonly (readonly [Id, string])[];
  value: Id;
  onChange: (id: Id) => void;
}) {
  return (
    <div className="hn-chapters" role="group" aria-label={label}>
      {tabs.map(([id, name]) => (
        <button
          key={id}
          type="button"
          className="hn-more"
          aria-pressed={value === id}
          onClick={() => {
            onChange(id);
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
