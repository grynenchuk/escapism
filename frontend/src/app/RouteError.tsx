import { useEffect, useState } from 'react';
import { useRouteError } from 'react-router';

import { reportError } from '@/features/tracking/reporting';
import { ErrorState } from '@/shared/components/ErrorState';

import { mayReload, reloadOnce } from './staleBuild';

export function RouteError() {
  const error = useRouteError();
  const [reloading] = useState(() => mayReload(error));
  useEffect(() => {
    if (reloading) {
      reloadOnce();
      return;
    }
    console.error(error);
    reportError(error);
  }, [error, reloading]);

  if (reloading) return null;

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
