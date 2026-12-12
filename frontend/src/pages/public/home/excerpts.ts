export type Mood = 'strength' | 'love' | 'cosy' | 'sad' | 'escape' | 'thoughtful';

export interface Excerpt {
  author: string;
  title: string;
  year?: number;
  mood: Mood;
  text: string;
}

/** Each mood finishes the sentence «Мені зараз хочеться …». */
export const MOODS: readonly { id: Mood; label: string }[] = [
  { id: 'strength', label: 'сили' },
  { id: 'love', label: 'кохання' },
  { id: 'cosy', label: 'затишку' },
  { id: 'sad', label: 'смутку' },
  { id: 'escape', label: 'втечі' },
  { id: 'thoughtful', label: 'роздумів' },
];

// Public-domain classics, shown until the platform has works of its own to put here.
export const EXCERPTS: readonly Excerpt[] = [
  {
    author: 'Леся Українка',
    title: 'Contra spem spero!',
    year: 1890,
    mood: 'strength',
    text: 'Гетьте, думи, ви хмари осінні!\nТож тепера весна золота!\nЧи то так у жалю, в голосінні\nПроминуть молодії літа?',
  },
  {
    author: 'Тарас Шевченко',
    title: 'І мертвим, і живим…',
    year: 1845,
    mood: 'thoughtful',
    text: 'Учітесь, брати мої,\nДумайте, читайте,\nІ чужому научайтесь,\nЙ свого не цурайтесь.',
  },
  {
    author: 'Іван Франко',
    title: 'Ой ти, дівчино, з горіха зерня…',
    mood: 'love',
    text: 'Ой ти, дівчино, з горіха зерня,\nЧом твоє серденько — колюче терня?\nЧом твої устоньки — тиха молитва,\nА твоє слово остре, як бритва?',
  },
  {
    author: 'Тарас Шевченко',
    title: 'Садок вишневий коло хати…',
    year: 1847,
    mood: 'cosy',
    text: 'Садок вишневий коло хати,\nХрущі над вишнями гудуть,\nПлугатарі з плугами йдуть,\nСпівають ідучи дівчата,\nА матері вечерять ждуть.',
  },
  {
    author: 'Леся Українка',
    title: 'Хотіла б я піснею стати…',
    mood: 'escape',
    text: 'Хотіла б я піснею стати\nУ сю хвилину ясну,\nЩоб вільно по світу літати,\nЩоб вітер розносив луну.',
  },
  {
    author: 'Іван Франко',
    title: 'Чого являєшся мені…',
    mood: 'sad',
    text: 'Чого являєшся мені\nУ сні?\nЧого звертаєш ти до мене\nЧудові очі ті ясні,\nСумні?',
  },
  {
    author: 'Іван Франко',
    title: 'Гімн',
    year: 1880,
    mood: 'strength',
    text: 'Вічний революціонер —\nДух, що тіло рве до бою,\nРве за поступ, щастя й волю, —\nВін живе, він ще не вмер.',
  },
  {
    author: 'Тарас Шевченко',
    title: 'Заповіт',
    year: 1845,
    mood: 'thoughtful',
    text: 'Як умру, то поховайте\nМене на могилі,\nСеред степу широкого,\nНа Вкраїні милій.',
  },
  {
    author: 'Леся Українка',
    title: 'Слово, чому ти не твердая криця…',
    year: 1896,
    mood: 'strength',
    text: 'Слово, чому ти не твердая криця,\nЩо серед бою так ясно іскриться?\nЧом ти не гострий, безжалісний меч,\nТой, що здійма вражі голови з плеч?',
  },
];
