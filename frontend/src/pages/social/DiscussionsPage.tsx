import '@/features/social/social.css';

import { BookOpen, MessagesSquare, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Composer } from '@/features/social/Composer';
import { FeedList } from '@/features/social/FeedList';
import { useDiscussions } from '@/features/social/social';

/**
 * Literary discussions in one place: the newest conversations under works, and topics people opened
 * about literature itself. Every entry leads to its work or its thread.
 */
export function DiscussionsPage() {
  const discussions = useDiscussions();
  const [params] = useSearchParams();
  const [opening, setOpening] = useState(params.get('new') === '1');

  return (
    <div className="sp-column">
      <title>Обговорення · Escapism</title>
      <div className="sp-head">
        <div>
          <p className="reader-kicker">Літературні розмови</p>
          <h1 className="sp-page-title">Обговорення</h1>
        </div>
        <button
          type="button"
          className="sp-button is-quiet"
          aria-expanded={opening}
          onClick={() => {
            setOpening(!opening);
          }}
        >
          <Plus aria-hidden="true" size={16} /> Нова тема
        </button>
      </div>
      <p className="sp-lead">
        Тут сходяться розмови з-під творів і теми про літературу загалом. Щоб обговорити конкретний
        текст, відкрий його в <Link to="/read">каталозі</Link> і виділи рядки, які зачепили.
      </p>

      {opening ? (
        <Composer
          withTopic
          submitLabel="Відкрити тему"
          placeholder="Про що хочеш поговорити? Сформулюй думку чи запитання."
          onDone={() => {
            setOpening(false);
          }}
        />
      ) : null}

      <FeedList
        query={discussions}
        empty={
          <div className="sp-empty">
            <MessagesSquare aria-hidden="true" size={40} />
            <strong>Розмови ще попереду</strong>
            <p>Обери твір у каталозі й залиш перше враження — або відкрий тему про літературу.</p>
            <Link to="/read" className="sp-button is-quiet">
              <BookOpen aria-hidden="true" size={16} /> До каталогу
            </Link>
          </div>
        }
      />
    </div>
  );
}
