import './group-chat.css';

import { ChevronDown, Hash, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { useCommunity } from '@/features/communities/api';
import { type GroupChat, type Topic, useTopicManage, useTopics } from '@/features/communities/chat';
import { GroupRow } from '@/features/inbox/InboxParts';

/** A thread by its name, with how much there is to read in it. The open one is being read already. */
export function TopicLink({
  slug,
  topic,
  active,
}: {
  slug: string;
  topic: Topic;
  active: boolean;
}) {
  const unread = active ? 0 : topic.unread;
  return (
    <Link
      to={`/messages/c/${slug}/${topic.id}`}
      className={`gc-topic ${unread ? 'is-unread' : ''}`}
      replace={active}
      aria-current={active ? 'page' : undefined}
    >
      <Hash aria-hidden="true" size={15} />
      <span className="gc-topic-name">{topic.title}</span>
      {unread ? (
        <span className="sp-count" aria-label={`Непрочитаних: ${String(unread)}`}>
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </Link>
  );
}

/** The field that starts a thread, for those who run the community. */
export function NewTopic({ slug }: { slug: string }) {
  const { add } = useTopicManage(slug);
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  return (
    <>
      <form
        className="gc-new"
        onSubmit={(event) => {
          event.preventDefault();
          const wanted = title.trim();
          if (!wanted || add.isPending) return;
          add.mutate(wanted, {
            onSuccess: (made) => {
              setTitle('');
              void navigate(`/messages/c/${slug}/${made.id}`, { replace: true });
            },
          });
        }}
      >
        <input
          aria-label="Назва нової гілки"
          placeholder="Нова гілка…"
          maxLength={80}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
        <button type="submit" aria-label="Створити гілку" disabled={!title.trim()}>
          <Plus aria-hidden="true" size={18} />
        </button>
      </form>
      {add.isError ? (
        <p className="sp-composer-error" role="alert">
          {add.error.message}
        </p>
      ) : null}
    </>
  );
}

/** A community in the list of chats. Its threads unfold under it; those of the open chat are unfolded. */
export function GroupEntry({
  chat,
  active,
  topicId,
}: {
  chat: GroupChat;
  active: boolean;
  topicId: string;
}) {
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? active;
  return (
    <div className={`gc-entry ${active ? 'is-current' : ''}`}>
      <div className="gc-entry-row">
        <GroupRow chat={chat} active={active} />
        <button
          type="button"
          className="gc-fold"
          aria-expanded={open}
          aria-label={`Гілки чату «${chat.name}»`}
          title={open ? 'Згорнути гілки' : 'Показати гілки'}
          onClick={() => {
            setChosen(!open);
          }}
        >
          <ChevronDown aria-hidden="true" size={18} />
        </button>
      </div>
      {open ? <SideTopics slug={chat.slug} topicId={active ? topicId : ''} /> : null}
    </div>
  );
}

function SideTopics({ slug, topicId }: { slug: string; topicId: string }) {
  const topics = useTopics(slug);
  const role = useCommunity(slug).data?.my_role;
  const staff = role === 'owner' || role === 'admin' || role === 'moderator';
  return (
    <nav className="gc-side" aria-label="Гілки">
      {topics.isPending ? <p className="gc-side-note">Завантажуємо гілки…</p> : null}
      {topics.isError ? <p className="gc-side-note">Гілки не завантажились.</p> : null}
      {topics.data?.map((topic) => (
        <TopicLink key={topic.id} slug={slug} topic={topic} active={topic.id === topicId} />
      ))}
      {staff ? <NewTopic slug={slug} /> : null}
    </nav>
  );
}
