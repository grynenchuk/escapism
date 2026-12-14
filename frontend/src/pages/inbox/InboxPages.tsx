import './inbox.css';

import {
  ArrowLeft,
  Bell,
  CheckCheck,
  ImagePlus,
  Lock,
  MessageCircle,
  Search,
  Send,
  Smile,
  UsersRound,
} from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import {
  CHATS,
  markRead,
  markUnread,
  NOTES,
  type NoteKind,
  useInbox,
} from '@/features/inbox/inbox';
import { ChatRow, KIND, NoteRow } from '@/features/inbox/InboxParts';
import { Avatar } from '@/features/shell/AppShell';

/*
 * Messages and notifications are not served by the new API yet. The pages work on sample data, marked
 * as such, with real read state on this device, so the flow can be tried end to end.
 */

export function MessagesPage() {
  const inbox = useInbox();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const activeId = params.get('chat');
  const chat = CHATS.find((item) => item.id === activeId);
  const selectedChatId = chat?.id;
  useEffect(() => {
    if (selectedChatId) markRead(`chat:${selectedChatId}`);
  }, [selectedChatId]);
  const shown = CHATS.filter((item) =>
    item.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div className="inbox">
      <SoonBanner
        icon={MessageCircle}
        title="Повідомлення"
        text="Особисті листування, групові чати й реакції переносимо зі старого Escapism. Поки що це приклади: читати можна, надсилати — ще ні."
      />
      <div className={`inbox-chat ${chat ? 'has-chat' : ''}`}>
        <aside className="inbox-list" aria-label="Розмови">
          <label className="inbox-search">
            <Search aria-hidden="true" size={16} />
            <span className="sr-only">Пошук розмов</span>
            <input
              type="search"
              value={query}
              placeholder="Пошук розмов…"
              onChange={(event) => {
                setQuery(event.target.value);
              }}
            />
          </label>
          <div className="inbox-rows">
            {shown.map((item) => (
              <ChatRow
                key={item.id}
                chat={item}
                unread={inbox.chatUnread(item)}
                active={item.id === chat?.id}
              />
            ))}
            {shown.length === 0 ? <p className="inbox-quiet">Нікого не знайшли.</p> : null}
          </div>
        </aside>

        {chat ? (
          <section className="inbox-thread" key={chat.id} aria-label={`Розмова: ${chat.name}`}>
            <header>
              <button
                type="button"
                className="inbox-back"
                aria-label="До розмов"
                onClick={() => {
                  setParams({});
                }}
              >
                <ArrowLeft aria-hidden="true" size={18} />
              </button>
              {chat.group ? (
                <span className="ib-group">
                  <UsersRound aria-hidden="true" size={18} />
                </span>
              ) : (
                <Avatar name={chat.name} size="sm" />
              )}
              <span className="inbox-thread-who">
                <strong>{chat.name}</strong>
                <small>{chat.group ? `${String(chat.members)} учасників` : 'у мережі'}</small>
              </span>
              <span className="inbox-preview-tag">Приклад</span>
            </header>
            <div className="inbox-bubbles">
              <p className="inbox-day">Сьогодні</p>
              {chat.messages.map((message, at) => (
                <div
                  key={at}
                  className={`inbox-bubble ${message.mine ? 'is-mine' : ''}`}
                  style={{ '--i': at } as CSSProperties}
                >
                  {chat.group && !message.mine ? <b>{message.who}</b> : null}
                  <span>{message.text}</span>
                  <time>
                    {message.time}{' '}
                    {message.mine ? <CheckCheck aria-hidden="true" size={13} /> : null}
                  </time>
                </div>
              ))}
              <p className="inbox-typing" aria-label="Співрозмовник друкує">
                <span />
                <span />
                <span />
              </p>
            </div>
            <form
              className="inbox-compose"
              onSubmit={(event) => {
                event.preventDefault();
              }}
            >
              <button type="button" disabled aria-label="Додати зображення">
                <ImagePlus aria-hidden="true" size={18} />
              </button>
              <button type="button" disabled aria-label="Емодзі">
                <Smile aria-hidden="true" size={18} />
              </button>
              <input disabled placeholder="Надсилання відкриється незабаром" />
              <button type="submit" disabled className="inbox-send" aria-label="Надіслати">
                <Send aria-hidden="true" size={18} />
              </button>
            </form>
          </section>
        ) : (
          <section className="inbox-pick">
            <span>
              <MessageCircle aria-hidden="true" size={34} />
            </span>
            <h2>Обери розмову</h2>
            <p>Тут з’являться листування з авторами, читачами й редакцією.</p>
            <p className="inbox-lock">
              <Lock aria-hidden="true" size={14} /> Особисті повідомлення бачиш лише ти й
              співрозмовник
            </p>
          </section>
        )}
      </div>
    </div>
  );
}

type Filter = 'all' | 'unread' | NoteKind;

const PREFS: { kind: NoteKind; text: string }[] = [
  { kind: 'like', text: 'Вподобання моїх творів' },
  { kind: 'comment', text: 'Коментарі й відповіді' },
  { kind: 'follow', text: 'Нові підписники' },
  { kind: 'mention', text: 'Згадки' },
  { kind: 'work', text: 'Нові твори авторів, за якими стежу' },
  { kind: 'community', text: 'Події та теми спільнот' },
];

export function NotificationsPage() {
  const inbox = useInbox();
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<Filter>('all');
  const settings = params.get('settings') === '1';
  const shown = NOTES.filter((note) =>
    filter === 'all' ? true : filter === 'unread' ? !inbox.isNoteRead(note) : note.kind === filter,
  );
  const groups = [
    { title: 'Сьогодні', items: shown.filter((note) => note.ago < 60 * 24) },
    {
      title: 'Цього тижня',
      items: shown.filter((note) => note.ago >= 60 * 24 && note.ago < 60 * 24 * 7),
    },
    { title: 'Раніше', items: shown.filter((note) => note.ago >= 60 * 24 * 7) },
  ].filter((group) => group.items.length);
  const filters: [Filter, string][] = [
    ['all', 'Усі'],
    ['unread', `Непрочитані${inbox.unreadNotes ? ` · ${String(inbox.unreadNotes)}` : ''}`],
    ['comment', 'Коментарі'],
    ['mention', 'Згадки'],
    ['follow', 'Підписки'],
    ['community', 'Спільноти'],
  ];

  return (
    <div className="inbox">
      <SoonBanner
        icon={Bell}
        title="Сповіщення"
        text="Вподобання, коментарі, підписки й новини спільнот. Зараз це приклади, але позначки «прочитано» вже працюють."
      />
      <div className="inbox-notes-layout">
        <section className="inbox-panel">
          <header className="inbox-notes-head">
            <div className="inbox-chips" role="tablist" aria-label="Фільтр">
              {filters.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={filter === id}
                  className={filter === id ? 'is-on' : ''}
                  onClick={() => {
                    setFilter(id);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="inbox-link"
              disabled={!inbox.unreadNotes}
              onClick={() => {
                markRead(...NOTES.map((note) => note.id));
              }}
            >
              <CheckCheck aria-hidden="true" size={15} /> Прочитати всі
            </button>
          </header>
          {groups.map((group) => (
            <div key={group.title} className="inbox-group">
              <h2>{group.title}</h2>
              {group.items.map((note) => (
                <div key={note.id} className="inbox-note-line">
                  <NoteRow note={note} read={inbox.isNoteRead(note)} />
                  {inbox.isNoteRead(note) ? (
                    <button
                      type="button"
                      className="inbox-mini"
                      onClick={() => {
                        markUnread(note.id);
                      }}
                    >
                      Непрочитане
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ))}
          {groups.length === 0 ? (
            <div className="inbox-empty">
              <CheckCheck aria-hidden="true" size={36} />
              <p>Усе прочитано. Можна спокійно повертатися до текстів ✨</p>
            </div>
          ) : null}
        </section>

        <aside
          className={`inbox-panel inbox-prefs ${settings ? 'is-lit' : ''}`}
          aria-labelledby="prefs-title"
        >
          <h2 id="prefs-title">Що надсилати</h2>
          <p className="inbox-quiet">Налаштування запрацюють разом зі справжніми сповіщеннями.</p>
          <ul>
            {PREFS.map(({ kind, text }) => {
              const Icon = KIND[kind].icon;
              return (
                <li key={kind} style={{ '--tone': KIND[kind].tone } as CSSProperties}>
                  <Icon aria-hidden="true" size={16} />
                  <span>{text}</span>
                  <input type="checkbox" role="switch" defaultChecked disabled aria-label={text} />
                </li>
              );
            })}
          </ul>
          {settings ? (
            <button
              type="button"
              className="inbox-link"
              onClick={() => {
                setParams({});
              }}
            >
              Готово
            </button>
          ) : null}
        </aside>
      </div>
      <p className="inbox-foot">
        А поки — <Link to="/read">зазирни до каталогу</Link>, там уже чекають нові тексти.
      </p>
    </div>
  );
}

function SoonBanner({
  icon: Icon,
  title,
  text,
}: {
  icon: typeof Bell;
  title: string;
  text: string;
}) {
  return (
    <header className="inbox-soon">
      <span className="inbox-soon-icon">
        <Icon aria-hidden="true" size={26} />
      </span>
      <div>
        <p className="inbox-soon-tag">Попередній перегляд</p>
        <h1>{title}</h1>
        <p>{text}</p>
      </div>
    </header>
  );
}
