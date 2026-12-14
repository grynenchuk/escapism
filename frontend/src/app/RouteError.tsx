import { useEffect } from 'react';
import { useRouteError } from 'react-router';

import { ErrorState } from '@/shared/components/ErrorState';

export function RouteError() {
  const error = useRouteError();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="reader-page">
      <ErrorState
        title="Сторінка не відкрилася"
        text="Щось пішло не так на нашому боці. Онови сторінку або повернись на головну."
        back={{ to: '/', label: 'На головну' }}
      />
    </div>
  );
}
