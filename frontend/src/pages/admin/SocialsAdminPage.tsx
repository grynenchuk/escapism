import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { Data, Panel } from '@/features/admin/ui';
import { NETWORKS } from '@/features/feedback/networks';
import { api, unwrap } from '@/shared/api/client';
import { ApiError } from '@/shared/api/errors';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

type Links = components['schemas']['SocialLinksOut'];

export function SocialsAdminPage() {
  // Nothing is hidden from the public answer, so the administration has no reading of its own.
  const links = useAdminData(['socials'], () => unwrap(api.GET('/api/v1/socials')));
  return (
    <Panel
      title="Посилання"
      hint="Щоб прибрати мережу зі сторінки, очисть її поле й збережи."
      actions={
        <Link className="adm-link" to="/find-us">
          Переглянути сторінку
        </Link>
      }
    >
      <Data query={links}>{(data) => <Editor initial={data} />}</Data>
    </Panel>
  );
}

function Editor({ initial }: { initial: Links }) {
  const client = useQueryClient();
  const [values, setValues] = useState(initial);
  const save = useAdminChange(async () => {
    const saved = await unwrap(api.PUT('/api/v1/admin/socials', { body: values }));
    // As the server keeps them: spaces trimmed, "https://" added to a bare address.
    setValues(saved);
    client.setQueryData(['socials'], saved);
  });
  const errors = save.error instanceof ApiError ? save.error.fields : {};
  return (
    <form
      className="grid max-w-2xl gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      {NETWORKS.map((network) => (
        <TextField
          key={network.id}
          label={network.name}
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={500}
          placeholder={network.example}
          value={values[network.id]}
          error={errors[network.id]}
          onChange={(event) => {
            save.reset();
            setValues({ ...values, [network.id]: event.target.value });
          }}
        />
      ))}
      {save.error ? <Notice tone="error" title={save.error.message} /> : null}
      {save.isSuccess ? <Notice tone="success" title="Посилання збережено" /> : null}
      <Button type="submit" busy={save.isPending} className="justify-self-start">
        Зберегти
      </Button>
    </form>
  );
}
