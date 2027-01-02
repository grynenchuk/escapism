import { useQuery } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import { plural } from '@/shared/lib/plural';

import './online.css';

const EVERY_MINUTE = 60_000;

export function useOnline() {
  return useQuery({
    queryKey: ['online'],
    queryFn: () => unwrap(api.GET('/api/v1/online')),
    refetchInterval: EVERY_MINUTE,
  });
}

/** How many are on the site now. Nothing at all until the number is known or when nobody is. */
export function OnlineNow() {
  const { data } = useOnline();
  if (!data?.count) return null;
  return (
    <p className="online-now">
      <span aria-hidden="true" />
      Зараз на сайті: {data.count} {plural(data.count, 'людина', 'людини', 'людей')}
    </p>
  );
}
