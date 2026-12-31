import { DocumentSections, Linked } from '@/shared/components/DocumentText';
import { PageHeading } from '@/shared/components/PageHeading';
import { SheetRow } from '@/shared/components/Sheet';
// A copy of backend/app/modules/seo/legal.json, which the server puts into the page for crawlers.
import legal from '@/shared/content/legal.json';

type Name = keyof typeof legal.documents;

function LegalPage({ name }: { name: Name }) {
  const page = legal.documents[name];
  return (
    <SheetRow note={`Редакція від ${legal.date}`}>
      <article className="max-w-prose wrap-break-word">
        <PageHeading title={page.title} />
        <p className="mt-6">
          <Linked text={page.intro} />
        </p>
        <DocumentSections sections={page.sections} />
      </article>
    </SheetRow>
  );
}

export function PrivacyPage() {
  return <LegalPage name="privacy" />;
}

export function TermsPage() {
  return <LegalPage name="terms" />;
}

export function DeleteAccountPage() {
  return <LegalPage name="delete-account" />;
}
