import { PageHeading } from '@/shared/components/PageHeading';
import { SheetRow } from '@/shared/components/Sheet';

export function HomePage() {
  return (
    <SheetRow note="Чистий аркуш">
      <PageHeading title="Час виходити з буденності" tab="Літературний простір" />
      <p className="mt-6 max-w-[34rem] font-reading text-reading lg:mt-8">
        Тут буде текст, з якого почнеться сьогоднішнє читання. Творів поки немає: вони з’являться,
        щойно автори їх опублікують.
      </p>
    </SheetRow>
  );
}
