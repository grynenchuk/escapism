import { Check } from 'lucide-react';

export type StepState = 'done' | 'error' | 'todo';

const SPOKEN: Record<StepState, string> = {
  done: ', пройдено',
  error: ', є помилки',
  todo: '',
};

/** The numbered steps of the form: where one is, what is filled in and where something is wrong. */
export function ContestSteps({
  labels,
  current,
  states,
  onPick,
}: {
  labels: readonly string[];
  current: number;
  states: StepState[];
  onPick: (step: number) => void;
}) {
  return (
    <nav aria-label="Кроки" className="contest-steps">
      <ol>
        {labels.map((label, at) => {
          const state = states[at] ?? 'todo';
          return (
            <li key={label} data-state={state}>
              <button
                type="button"
                aria-current={current === at ? 'step' : undefined}
                onClick={() => {
                  onPick(at);
                }}
              >
                <span className="contest-step-mark">
                  {state === 'error' ? (
                    <span aria-hidden="true">!</span>
                  ) : state === 'done' ? (
                    <Check aria-hidden="true" size={18} strokeWidth={3} />
                  ) : (
                    <span aria-hidden="true">{at + 1}</span>
                  )}
                </span>
                <span className="contest-step-name">{label}</span>
                <span className="sr-only">
                  , крок {at + 1} з {labels.length}
                  {SPOKEN[state]}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
