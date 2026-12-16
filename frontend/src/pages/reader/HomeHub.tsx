import '@/pages/chat/chat.css';
import './hub.css';

import { ArrowDownRight, Send } from 'lucide-react';
import { type CSSProperties, type SyntheticEvent, useState } from 'react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { clock, ONLINE, send, useChat } from '@/features/chat/chat';
import type { components } from '@/shared/api/schema';
import { EXCERPTS } from '@/shared/content/excerpts';

type Work = components['schemas']['WorkCard'];

/*
 * The home page's "what to do now" strip, set like the public home: three numbered columns between
 * hairline rules — a door to the literary Tinder, a corner of the common chat and the line of the day.
 */

export function HomeHub({ works, me }: { works: Work[]; me: string }) {
  return (
    <section className="hub" aria-label="Чим зайнятись зараз" data-reveal>
      <TinderDoor works={works} />
      <ChatCorner me={me} />
      <LineOfDay />
    </section>
  );
}

function Kicker({ no, children }: { no: number; children: string }) {
  return (
    <p className="hub-kicker">
      <b>№ {no}</b> {children}
    </p>
  );
}

function TinderDoor({ works }: { works: Work[] }) {
  const deck = works.slice(0, 3);
  return (
    <Link to="/discover" className="hub-card">
      <Kicker no={1}>Літературний тіндер</Kicker>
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

function ChatCorner({ me }: { me: string }) {
  const chat = useChat(me);
  const [draft, setDraft] = useState('');
  const last = chat.inChannel('general').slice(-3);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    send('general', me, draft);
    setDraft('');
  };
  return (
    <section className="hub-card" aria-labelledby="hub-chat-title">
      <p className="hub-kicker">
        <b>№ 2</b> <span>Загальний чат</span>
        <span className="hub-online">
          <span className="chat-dot" aria-hidden="true" /> {ONLINE.length + 1} тут
        </span>
      </p>
      <h2 id="hub-chat-title">Про що зараз говорять</h2>
      <ol className="hub-chat-list">
        {last.map((message) => (
          <li key={message.id}>
            <p>
              <b>{message.mine ? 'Ти' : message.who}</b>
              <time>{clock(message.at)}</time>
              <span>{message.text}</span>
            </p>
          </li>
        ))}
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

function LineOfDay() {
  const [day] = useState(() => Math.floor(Date.now() / 86_400_000));
  const line = EXCERPTS[day % EXCERPTS.length];
  if (!line) return null;
  return (
    <figure className="hub-card hub-line">
      <Kicker no={3}>Рядки дня</Kicker>
      <blockquote>{line.text}</blockquote>
      <figcaption>
        — {line.author}, «{line.title}»{line.year ? `, ${String(line.year)}` : ''}
      </figcaption>
    </figure>
  );
}
