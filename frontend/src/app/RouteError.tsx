import { useEffect } from 'react';
import { useRouteError } from 'react-router';

import { Button } from '@/shared/components/Button';
import { PageHeading } from '@/shared/components/PageHeading';
import { SheetRow } from '@/shared/components/Sheet';

export function RouteError() {
  const error = useRouteError();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <SheetRow>
      <PageHeading title="Сторінка не відкрилася" />
      <p className="mt-4 max-w-prose">Щось пішло не так на нашому боці. Онови сторінку.</p>
      <Button
        className="mt-6"
        onClick={() => {
          window.location.reload();
        }}
      >
        Оновити сторінку
      </Button>
    </SheetRow>
  );
}
