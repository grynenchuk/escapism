import type { components } from '@/shared/api/schema';

import type { Tone } from './ui';

type Schemas = components['schemas'];

export const METRIC_LABELS: Record<Schemas['Metric']['key'], string> = {
  registrations: 'Реєстрації',
  active_users: 'Активні користувачі',
  new_authors: 'Нові автори',
  publications: 'Публікації',
  views: 'Перегляди',
  readers: 'Читачі',
  discussions: 'Обговорення',
  comments: 'Коментарі',
  reactions: 'Реакції',
  follows: 'Підписки',
  work_likes: 'Вподобання творів',
  work_saves: 'Збереження творів',
  visits: 'Візити',
};

/** What exactly each number counts, shown next to it. */
export const METRIC_HINTS: Record<Schemas['Metric']['key'], string> = {
  registrations: 'Нові облікові записи.',
  active_users: 'Люди, які входили або продовжували сеанс у ці дні. Один раз за період.',
  new_authors: 'Ті, хто вперше опублікував твір.',
  publications: 'Опубліковані твори, крім прихованих адміністрацією.',
  views:
    'Твір відкрили або бачили його картку з текстом: один перегляд на читача, твір і день. Вподобання, збереження чи поширення теж означає перегляд, навіть від модератора. Автори й боти не враховуються.',
  readers: 'Різні читачі, які відкрили хоча б один твір.',
  discussions: 'Нові дописи в стрічці та під творами.',
  comments: 'Відповіді в обговореннях і під творами.',
  reactions: 'Реакції на дописи й коментарі.',
  follows: 'Нові підписки на авторів.',
  work_likes: 'Вподобання, поставлені творам і не зняті.',
  work_saves: 'Твори, додані до збережених і не прибрані.',
  visits: 'Одна людина за один день, скільки б сторінок вона не відкрила.',
};

export const SECTION_LABELS: Record<string, string> = {
  home: 'Головна',
  read: 'Каталог',
  works: 'Твори',
  authors: 'Сторінки авторів',
  certificates: 'Сертифікати',
  contests: 'Конкурси',
  duels: 'Дуелі',
  events: 'Події',
  communities: 'Сторінки спільнот',
  community: 'Спільнота',
  discussions: 'Обговорення',
  posts: 'Дописи',
  messages: 'Повідомлення',
  chat: 'Загальний чат',
  people: 'Люди',
  discover: 'Відкриття',
  notifications: 'Сповіщення',
  shop: 'Магазин',
  premium: 'Преміум',
  auction: 'Аукціон',
  wallet: 'Гаманець',
  rewards: 'Нагороди',
  wheel: 'Колесо фортуни',
  letters: 'Листи без адреси',
  rules: 'Правила',
  reader: 'Кабінет читача',
  account: 'Обліковий запис',
  achievements: 'Досягнення',
  appearance: 'Оформлення',
  author: 'Кабінет автора',
  'sign-in': 'Вхід',
  register: 'Реєстрація',
  other: 'Інше',
};

export const DEVICE_LABELS: Record<string, string> = {
  desktop: 'Комп’ютер',
  phone: 'Телефон',
  tablet: 'Планшет',
};

export const SPEED_LABELS: Record<string, string> = {
  lcp: 'Поява головного вмісту (LCP)',
  inp: 'Відгук на дії (INP)',
  cls: 'Зсуви сторінки (CLS)',
  ttfb: 'Перша відповідь сервера (TTFB)',
};

export const SEARCH_LABELS: Record<string, string> = {
  catalogue: 'Каталог',
  people: 'Люди',
  events: 'Події',
  contests: 'Конкурси',
};

export const FORMAT_LABELS: Record<string, string> = {
  post: 'Допис',
  article: 'Стаття',
  book: 'Книга',
};

export const STATE_LABELS: Record<Schemas['AdminWork']['state'], string> = {
  published: 'Опубліковано',
  draft: 'Чернетка',
  hidden: 'Приховано',
};

export const USER_STATUS_LABELS: Record<Schemas['UserStatus'], string> = {
  active: 'Активний',
  suspended: 'Заблокований',
  deactivated: 'Деактивований',
};

export const STATE_TONES: Record<Schemas['AdminWork']['state'], Tone> = {
  published: 'good',
  draft: 'quiet',
  hidden: 'bad',
};

export const USER_STATUS_TONES: Record<Schemas['UserStatus'], Tone> = {
  active: 'good',
  suspended: 'bad',
  deactivated: 'quiet',
};

export const FEATURE_LABELS: Record<string, string> = {
  works: 'Публікації творів',
  posts: 'Дописи',
  replies: 'Коментарі',
  reactions: 'Реакції',
  follows: 'Підписки',
  stories: 'Історії',
  story_comments: 'Коментарі до історій',
  community_chat: 'Чати спільнот',
  private_messages: 'Особисті повідомлення',
  contest_entries: 'Заявки на конкурси',
  contest_votes: 'Голосування в конкурсах',
  event_signups: 'Записи на події',
  event_favourites: 'Обрані події',
  work_likes: 'Вподобання творів',
  work_saves: 'Збереження творів',
  duels: 'Виклики на дуель',
  duel_votes: 'Голосування в дуелях',
  community_joins: 'Вступ у спільноти',
  shop_purchases: 'Покупки в магазині',
  achievements: 'Отримані досягнення',
  titles: 'Отримані титули',
  certificates: 'Видані сертифікати',
  story_views: 'Перегляди історій',
  story_likes: 'Вподобання історій',
  chat_reactions: 'Реакції в чатах спільнот',
  message_reactions: 'Реакції в особистих повідомленнях',
};

export const AWARD_LABELS: Record<string, string> = {
  place: 'Призові місця',
  finalist: 'Фіналісти',
  participant: 'Участь',
  jury: 'Відзнаки журі',
  audience: 'Приз глядацьких симпатій',
  debut: 'Дебют',
  discovery: 'Відкриття',
  contribution: 'Внесок',
  laureate: 'Лауреати',
};

export const ACTION_LABELS: Record<string, string> = {
  'achievement.create': 'Створено досягнення',
  'achievement.remove': 'Видалено досягнення',
  'achievement.revoke': 'Відкликано досягнення',
  'achievement.update': 'Змінено досягнення',
  'award.grant': 'Вручено нагороду',
  'award.revoke': 'Відкликано нагороду',
  'category.create': 'Створено категорію',
  'category.delete': 'Видалено категорію',
  'category.update': 'Змінено категорію',
  'certificate.issue': 'Видано сертифікат',
  'certificate.reissue': 'Перевидано сертифікат',
  'certificate.revoke': 'Відкликано сертифікат',
  'certificate.template': 'Змінено шаблон сертифіката',
  'community.delete': 'Видалено спільноту',
  'community.image_delete': 'Видалено зображення спільноти',
  'contest.cancel': 'Скасовано конкурс',
  'contest.confirm': 'Підтверджено підсумки конкурсу',
  'contest.delete': 'Видалено конкурс',
  'contest.entry_remove': 'Знято заявку з конкурсу',
  'contest.judge_accept': 'Прийнято запрошення в журі',
  'contest.judge_decline': 'Відхилено запрошення в журі',
  'contest.judge_invite': 'Запрошено до журі',
  'contest.judge_remove': 'Знято з журі',
  'contest.publish': 'Опубліковано конкурс',
  'contest.transfer': 'Передано конкурс',
  'contest.update': 'Змінено конкурс',
  'duel.cancel': 'Скасовано дуель',
  'duel.theme_add': 'Додано тему тижня',
  'duel.theme_entry_remove': 'Прибрано текст із теми тижня',
  'duel.theme_remove': 'Прибрано тему тижня',
  'event.cancel': 'Скасовано подію',
  'event.delete': 'Видалено подію',
  'event.highlight': 'Призначено подію періоду',
  'event.highlight_remove': 'Знято подію періоду',
  'event.image_delete': 'Видалено зображення події',
  'honours.recount': 'Перераховано відзнаки автора',
  'honours.recount_all': 'Перераховано всі відзнаки',
  'job.retry': 'Повторено фонове завдання',
  'post.hide': 'Приховано допис',
  'post.remove': 'Видалено допис',
  'post.restore': 'Повернено допис',
  'qualification.approve': 'Підтверджено кваліфікацію',
  'qualification.grant': 'Надано кваліфікацію',
  'qualification.reject': 'Відхилено заявку на кваліфікацію',
  'qualification.revoke': 'Відкликано кваліфікацію',
  'shop.item_create': 'Додано товар',
  'shop.item_grant': 'Видано товар',
  'premium.restore': 'Повернуто Преміум зі старого сайту',
  'shop.item_preview': 'Змінено прев’ю товару',
  'shop.item_update': 'Змінено товар',
  'story.community_delete': 'Видалено історію спільноти',
  'story.community_edit': 'Змінено історію спільноти',
  'story.community_publish': 'Опубліковано історію спільноти',
  'story.moderate_delete': 'Модератор видалив історію',
  'title.create': 'Створено титул',
  'title.grant': 'Надано титул',
  'complaint.rejected': 'Відхилено скаргу',
  'complaint.resolved': 'Задоволено скаргу',
  'complaint.reviewing': 'Взято скаргу в роботу',
  'suggestion.answer': 'Відповідь на пропозицію',
  'support.update': 'Змінено сторінку «Підтримати»',
  'socials.update': 'Змінено посилання на соцмережі',
  'decor.update': 'Змінено оформлення сайту',
  'showcase.pick': 'Поставлено на головну',
  'showcase.reset': 'Повернуто вибір читачів на головній',
  'showcase.choose': 'Додано до вибору редакції',
  'showcase.exclude': 'Виключено з добірок головної',
  'showcase.unmark': 'Знято позначку редакції',
  'editorial.note': 'Залишено помітку редакції',
  'backup.create': 'Створено копію бази',
  'backup.download': 'Завантажено копію бази',
  'backup.delete': 'Видалено копію бази',
  'editorial.propose': 'Запропоновано варіант тексту',
  'title.revoke': 'Відкликано титул',
  'title.update': 'Змінено титул',
  'user.deactivate': 'Деактивовано обліковий запис',
  'user.delete_self': 'Користувач видалив свій запис',
  'user.password_change': 'Змінено пароль',
  'user.password_reset': 'Скинуто пароль',
  'user.publishing_allow': 'Повернено право публікувати',
  'user.publishing_restrict': 'Обмежено публікацію',
  'user.reactivate': 'Відновлено обліковий запис',
  'user.restore': 'Розблоковано користувача',
  'user.roles': 'Змінено ролі',
  'user.suspend': 'Заблоковано користувача',
  'wallet.deduct': 'Списано з гаманця',
  'wallet.grant': 'Нараховано в гаманець',
  'work.category': 'Змінено категорію твору',
  'work.hide': 'Приховано твір',
  'work.restore': 'Повернено твір',
};

export const actionLabel = (action: string) => ACTION_LABELS[action] ?? action;

export const TARGET_LABELS: Record<string, string> = {
  user: 'Користувач',
  work: 'Твір',
  complaint: 'Скарга',
  suggestion: 'Пропозиція',
  support: 'Сторінка підтримки',
  socials: 'Соцмережі сайту',
  decor: 'Оформлення сайту',
  post: 'Допис',
  category: 'Категорія',
  contest: 'Конкурс',
  event: 'Подія',
  community: 'Спільнота',
  job: 'Фонове завдання',
  achievement: 'Досягнення',
  award: 'Нагорода',
  certificate: 'Сертифікат',
  certificate_template: 'Шаблон сертифіката',
  duel: 'Дуель',
  duel_theme: 'Тема тижня',
  shop_item: 'Товар',
  story: 'Історія',
  system: 'Система',
  title: 'Титул',
  wallet: 'Гаманець',
};

/** Names of the common extra facts of an audit entry. */
export const DETAIL_LABELS: Record<string, string> = {
  reason: 'причина',
  from: 'було',
  to: 'стало',
  status: 'стан був',
};

export const PREMIUM_LEVEL_LABELS = {
  newcomer: 'Новачок',
  regular: 'Постійний',
  legend: 'Легенда',
} as const;
