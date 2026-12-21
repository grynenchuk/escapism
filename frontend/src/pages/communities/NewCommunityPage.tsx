import { useNavigate } from 'react-router';

import { useCreateCommunity } from '@/features/communities/api';
import { CommunityForm } from '@/features/communities/CommunityForm';
import { Masthead } from '@/shared/components/Masthead';

export function NewCommunityPage() {
  const create = useCreateCommunity();
  const navigate = useNavigate();
  return (
    <div className="mx-auto grid w-full max-w-(--page-wide) min-w-0 gap-6">
      <title>Нова спільнота · Escapism</title>
      <Masthead
        kicker="Спільнота"
        title="Нова спільнота"
        lead="Зберіть людей навколо того, що читаєте й пишете. Потрібен публічний профіль."
      />
      <CommunityForm
        submitLabel="Створити спільноту"
        busy={create.isPending}
        error={create.error}
        onSubmit={(body) => {
          create.mutate(body, {
            onSuccess: (community) => void navigate(`/communities/${community.slug}`),
          });
        }}
      />
    </div>
  );
}
