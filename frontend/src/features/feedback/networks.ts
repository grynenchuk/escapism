import { AtSign, Camera, type LucideIcon, Music2, Send, ThumbsUp } from 'lucide-react';

import type { components } from '@/shared/api/schema';

export type Network = keyof components['schemas']['SocialLinksIn'];

/** The networks the site may be on, in the order shown here and in the administration. */
export const NETWORKS: {
  id: Network;
  name: string;
  /** What one finds there. */
  about: string;
  icon: LucideIcon;
  example: string;
}[] = [
  {
    id: 'telegram',
    name: 'Telegram',
    about: 'Новини сайту та анонси подій',
    icon: Send,
    example: 'https://t.me/назва',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    about: 'Цитати, обкладинки й автори',
    icon: Camera,
    example: 'https://www.instagram.com/назва',
  },
  {
    id: 'threads',
    name: 'Threads',
    about: 'Розмови про тексти й письмо',
    icon: AtSign,
    example: 'https://www.threads.net/@назва',
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    about: 'Короткі відео про книжки та авторів',
    icon: Music2,
    example: 'https://www.tiktok.com/@назва',
  },
  {
    id: 'facebook',
    name: 'Facebook',
    about: 'Оголошення та спільнота',
    icon: ThumbsUp,
    example: 'https://www.facebook.com/назва',
  },
];
