import { number } from './labels';
import { percentOf } from './progress';
import type { Achievement } from './types';

/** The whole way to a goal in one bar, then what each condition still asks for. */
export function ProgressBars({ name, steps }: { name: string; steps: Achievement['progress'] }) {
  const percent = percentOf(steps);
  return (
    <div className="hn-way">
      <div className="hn-total">
        <progress max={100} value={percent} aria-label={`${name}: загальний прогрес`} />
        <strong>{percent}%</strong>
      </div>
      <ul className="hn-steps">
        {steps.map((step) => (
          <li key={step.metric}>
            <span>{step.label}</span>
            <span>
              {number(Math.min(step.value, step.threshold))} / {number(step.threshold)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
