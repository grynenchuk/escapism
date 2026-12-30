import '@/pages/chat/chat.css';
import './hub.css';

import { ArrowDownRight, Send } from 'lucide-react';
import { type CSSProperties, type SyntheticEvent, useState } from 'react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { clock, useChat } from '@/features/chat/chat';
import type { components } from '@/shared/api/schema';
import { NotSent } from '@/shared/components/NotSent';

type Work = components['schemas']['WorkCard'];

/*
 * Beside the feed on the home page: a door to the literary Tinder, and a corner of the common chat.
 */

export function HomeHub({ works }: { works: Work[] }) {
  return (
    <section className="hub" aria-label="Чим зайнятись зараз">
      <TinderDoor works={works} />
      <ChatCorner />
    </section>
  );
}

function Kicker({ children }: { children: string }) {
  return <p className="hub-kicker">{children}</p>;
}

function TinderDoor({ works }: { works: Work[] }) {
  const deck = works.slice(0, 3);
  return (
    <Link to="/discover" className="hub-card">
      <Kicker>Літературний тіндер</Kicker>
      <h2>Гортай тексти, як листи: що зачепить — залиш собі</h2>
      <span className="hub-deck" aria-hidden="true">
        {deck.map((work, at) => (
          <span key={work.id} className="hub-deck-card" style={{ '--i': at } as CSSProperties}>
            <b>{work.title}</b>
            <small>
              {work.author.alias}
              <UserBadge appearance={work.author.appearance} size={14} />
            </small>
          </span>
        ))}
      </span>
      <span className="hub-deck-marks" aria-hidden="true">
        <span>← далі</span>
        <span>моє →</span>
      </span>
      <span className="hub-link">
        Почати гортати <ArrowDownRight aria-hidden="true" size={16} />
      </span>
    </Link>
  );
}

function ChatCorner() {
  const chat = useChat();
  const [draft, setDraft] = useState('');
  const last = chat.inChannel('general').slice(-3);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    chat.send({ channel: 'general', body });
    setDraft('');
  };
  return (
    <section className="hub-card" aria-labelledby="hub-chat-title">
      <p className="hub-kicker">
        <span>Загальний чат</span>
      </p>
      <h2 id="hub-chat-title">Про що зараз говорять</h2>
      <ol className="hub-chat-list">
        {last.map((message) => {
          const unsent = chat.onItsWay(message.id);
          return (
            <li key={message.id}>
              <p>
                <b>{message.mine ? 'Ти' : message.author.alias}</b>
                <time>{clock(Date.parse(message.created_at))}</time>
                <span>{message.body}</span>
              </p>
              {unsent ? <NotSent item={unsent} /> : null}
            </li>
          );
        })}
      </ol>
      <form className="hub-chat-form" onSubmit={submit}>
        <label htmlFor="hub-chat-input" className="sr-only">
          Написати в загальний чат
        </label>
        <input
          id="hub-chat-input"
          value={draft}
          maxLength={500}
          placeholder="Привітайся з усіма…"
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
        <button type="submit" aria-label="Надіслати" disabled={!draft.trim()}>
          <Send aria-hidden="true" size={16} />
        </button>
      </form>
      <Link to="/chat" className="hub-link">
        Увесь чат <ArrowDownRight aria-hidden="true" size={16} />
      </Link>
    </section>
  );
}
