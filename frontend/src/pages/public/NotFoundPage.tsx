import { ButtonLink } from '@/shared/components/Button';
import { PageHeading } from '@/shared/components/PageHeading';
import { SheetRow } from '@/shared/components/Sheet';

export function NotFoundPage() {
  return (
    <SheetRow note="404">
      <PageHeading title="Цієї сторінки немає" />
      <p className="mt-4 max-w-prose">Можливо, у посиланні помилка або твір прибрали.</p>
      <ButtonLink to="/" className="mt-6">
        На головну
      </ButtonLink>
    </SheetRow>
  );
}
