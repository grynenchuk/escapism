/** The currency's sign: a four-pointed spark. Always next to a number that is also read aloud. */
export function Spark({ size = 16 }: { size?: number }) {
  return (
    <svg className="eco-spark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M12 1c.9 6.2 4.8 10.1 11 11-6.2.9-10.1 4.8-11 11-.9-6.2-4.8-10.1-11-11C7.2 11.1 11.1 7.2 12 1Z"
      />
    </svg>
  );
}

/** An amount of Sparks: the sign and the number, with the word for screen readers. */
export function Amount({
  value,
  signed = false,
  size = 16,
}: {
  value: number;
  signed?: boolean;
  size?: number;
}) {
  return (
    <span className="eco-amount">
      <Spark size={size} />
      <span>
        {signed && value > 0 ? '+' : ''}
        {value.toLocaleString('uk-UA')}
      </span>
      <span className="sr-only"> Іскорок</span>
    </span>
  );
}
