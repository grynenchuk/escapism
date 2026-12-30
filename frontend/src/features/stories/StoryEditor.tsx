import './stories.css';
import './editor.css';

import {
  Captions,
  Feather,
  ImagePlus,
  Images,
  Link2,
  LoaderCircle,
  Palette,
  Send,
  Trash2,
  Type,
  Undo2,
  BookOpen,
  X,
} from 'lucide-react';
import {
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { useIsPremium } from '@/features/premium/api';
import { api } from '@/shared/api/client';
import { IMAGE_TYPES } from '@/shared/lib/shrinkImage';

import {
  readStoryFile,
  type Story,
  type StoryMedia,
  type StoryPlace,
  type StoryPost,
  type StoryText,
  useSaveStory,
  useUploadStoryFile,
} from './api';
import { CaptionPanel, CardPanel, LinkPanel, LookPanel, Panel, WorkPanel } from './EditorPanels';
import { webAddress } from './link';
import { PostFace, WorkFace } from './StoryCards';
import { StoryFrame } from './StoryFrame';
import { StoryCanvas, StoryGlow, type StoryWork } from './StoryStage';
import { TextStudio } from './TextStudio';
import { CARD, MOST_TEXTS, NEW_TEXT, place } from './textStyle';
import { useStoryThings } from './things';
import { Unlock } from './Unlock';
import { useTextGestures } from './useTextGestures';
import { useVisibleArea } from './useVisibleArea';

const FILES: readonly string[] = IMAGE_TYPES;
/** How long a text taken away can be put back. */
const REGRET = 5000;

type PanelName = 'look' | 'work' | 'post' | 'link' | 'caption';
const isPanel = (name: unknown): name is PanelName => name === 'link' || name === 'caption';

/**
 * Makes or changes a story. The story itself is the editor: a tap writes on it, fingers move, stretch and
 * turn the words, and everything else rises from its foot. What stands there is what viewers will see.
 * `community` decides on whose behalf it is published, and is said at the top.
 */
export function StoryEditor({
  community,
  story,
  start,
  onClose,
}: {
  community?: { slug: string; name: string } | undefined;
  story?: Story | undefined;
  /** What a new story is to be told about. */
  start?: { work?: StoryWork; post?: StoryPost; caption?: string } | undefined;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const studio = useRef<{ done: () => void }>(null);
  const premium = useIsPremium();
  const save = useSaveStory(story?.id);
  const upload = useUploadStoryFile();
  const [media, setMedia] = useState<StoryMedia | null>(story?.media ?? null);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState('');
  // Uploaded here and not yet published: thrown away if not used.
  const loose = useRef(new Set<string>());
  // Which choice of a file is the last one: an answer to an earlier one comes too late.
  const choice = useRef(0);
  const [texts, setTexts] = useState<StoryText[]>(story?.texts ?? []);
  const [caption, setCaption] = useState(story?.caption ?? start?.caption ?? '');
  const [background, setBackground] = useState(story?.background ?? (start ? 'night' : 'plum'));
  const [frame, setFrame] = useState(story?.frame ?? '');
  const [work, setWork] = useState<StoryWork | null>(story?.work ?? start?.work ?? null);
  const [post, setPost] = useState<StoryPost | null>(story?.post ?? start?.post ?? null);
  // Older stories have a card without a place: it stands in the middle.
  const [card, setCard] = useState<StoryPlace | null>(story ? story.card : CARD);
  const things = useStoryThings();
  const [link, setLink] = useState(story?.link ?? null);
  const [panel, setPanel] = useState<PanelName | null>(null);
  const [writing, setWriting] = useState<{ index: number; item: StoryText; frame: number } | null>(
    null,
  );
  const [removed, setRemoved] = useState<{ what: string; back: () => void } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [changed, setChanged] = useState(false);
  useVisibleArea(ref);

  const address = link ? webAddress(link.url) : null;
  const wrong = Boolean(link?.url.trim()) && address === null;
  const behalf = story?.community ?? community;
  const content = Boolean(media ?? work ?? post ?? texts.length > 0);
  const [missing] = things.missing({ texts, background, frame }, story);
  const empty = !content && !caption && !address && !writing;

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  useEffect(() => {
    if (!removed) return;
    const timer = window.setTimeout(() => {
      setRemoved(null);
    }, REGRET);
    return () => {
      window.clearTimeout(timer);
    };
  }, [removed]);

  const forget = (id: string) =>
    void api.DELETE('/api/v1/media/{media_id}', { params: { path: { media_id: id } } });
  const discard = (keep?: string) => {
    for (const id of loose.current)
      if (id !== keep) {
        loose.current.delete(id);
        forget(id);
      }
  };
  const close = () => {
    choice.current += 1;
    discard();
    onClose();
  };
  /** One step back: out of a text, out of a panel, and only then out of the editor. */
  const back = () => {
    if (writing) studio.current?.done();
    else if (leaving) setLeaving(false);
    else if (panel) setPanel(null);
    else if (changed) setLeaving(true);
    else close();
  };

  const change = (index: number, patch: Partial<StoryPlace>) => {
    setChanged(true);
    if (index === texts.length) {
      setCard({ ...(card ?? CARD), ...patch });
      return;
    }
    setTexts((current) => current.map((item, at) => (at === index ? { ...item, ...patch } : item)));
  };
  const dropCard = () => {
    setChanged(true);
    setPanel(null);
    setRemoved({
      what: 'Картку прибрано',
      back: () => {
        setWork(work);
        setPost(post);
        setCard(CARD);
      },
    });
    setWork(null);
    setPost(null);
  };
  const remove = (index: number) => {
    if (index === texts.length) {
      dropCard();
      return;
    }
    const item = texts[index];
    if (!item) return;
    setChanged(true);
    setRemoved({
      what: 'Напис прибрано',
      back: () => {
        // Dropped into the bin it would come back under the bin.
        const again = { ...item, y: Math.min(item.y, 75) };
        setTexts((now) => [...now.slice(0, index), again, ...now.slice(index)]);
      },
    });
    setTexts(texts.filter((_, at) => at !== index));
  };
  const write = (index: number | null) => {
    if (index === null && texts.length >= MOST_TEXTS) {
      setFailed(`На одній історії вміщається до ${String(MOST_TEXTS)} написів.`);
      return;
    }
    setPanel(null);
    setFailed('');
    const last = texts.at(-1);
    // The first words do not fall on the card.
    const free = work || post ? ((card ?? CARD).y > 55 ? 20 : 78) : 50;
    const item = (index === null ? undefined : texts[index]) ?? {
      ...NEW_TEXT,
      // A new text looks like the last one and stands below it.
      ...(last ? { font: last.font, color: last.color, plate: last.plate, align: last.align } : {}),
      y: last ? place(last.y > 78 ? 22 : last.y + 12) : free,
    };
    setWriting({ index: index ?? texts.length, item, frame: stage.current?.offsetWidth ?? 360 });
  };
  const written = (item: StoryText) => {
    if (!writing) return;
    setWriting(null);
    const { index } = writing;
    if (!item.text) {
      if (index < texts.length) remove(index);
      return;
    }
    setChanged(true);
    setTexts(
      index < texts.length ? texts.map((old, at) => (at === index ? item : old)) : [...texts, item],
    );
  };
  const open = (name: PanelName) => {
    setPanel(panel === name ? null : name);
    if (name === 'link' && !link) setLink({ url: '', label: '' });
  };
  const { hands, held } = useTextGestures({
    texts: post || work ? [...texts, card ?? CARD] : texts,
    onChange: change,
    onRemove: remove,
    onTap: (tapped) => {
      if (tapped === texts.length) setPanel(post ? 'post' : 'work');
      else if (typeof tapped === 'number') write(tapped);
      else if (isPanel(tapped)) setPanel(tapped);
      // Beside an open panel the story is what puts it away.
      else if (panel) setPanel(null);
      else write(null);
    },
  });

  const choose = async (file: File | undefined) => {
    if (!file || sending) return;
    const mine = (choice.current += 1);
    const before = media;
    const late = () => choice.current !== mine;
    setFailed('');
    setPanel(null);
    setSending(true);
    try {
      const { ready, preview } = await readStoryFile(file);
      if (late()) return;
      // The photo stands on the story at once; the server gets it meanwhile.
      if (preview) setMedia({ id: '', url: preview, content_type: ready.type });
      const saved = await upload.mutateAsync(ready);
      if (late()) {
        forget(saved.id);
        return;
      }
      loose.current.add(saved.id);
      discard(saved.id);
      setChanged(true);
      setMedia({ id: saved.id, url: preview ?? saved.url, content_type: saved.content_type });
    } catch (error) {
      if (late()) return;
      setMedia(before);
      setFailed(error instanceof Error ? error.message : 'Файл не завантажився. Спробуй ще раз.');
    }
    setSending(false);
  };
  const dropMedia = () => {
    choice.current += 1;
    setChanged(true);
    setSending(false);
    setMedia(null);
    discard();
  };
  const publish = () => {
    save.mutate(
      {
        community_slug: story ? null : (community?.slug ?? null),
        work_slug: work?.slug ?? null,
        post_id: post?.id ?? null,
        card: work || post ? card : null,
        frame,
        media_id: media?.id ?? null,
        caption,
        texts,
        background,
        link: link && address ? { url: address, label: link.label.trim() } : null,
      },
      {
        onSuccess: () => {
          if (media) loose.current.delete(media.id);
          close();
        },
      },
    );
  };

  /** A file dropped on the editor or pasted into it is the same as a chosen one. */
  const fileOf = (data: DataTransfer) => [...data.files].find((file) => FILES.includes(file.type));
  const given = {
    onDragOver: (event: DragEvent) => {
      event.preventDefault();
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      void choose(fileOf(event.dataTransfer));
    },
    onPaste: (event: ClipboardEvent) => {
      void choose(fileOf(event.clipboardData));
    },
  };

  /** The same with the keyboard: arrows move a text, plus and minus stretch it. */
  const onTextKey = (index: number, event: KeyboardEvent) => {
    const item = texts[index] ?? card ?? CARD;
    const step = event.shiftKey ? 5 : 1;
    const moves: Partial<Record<string, Partial<StoryText>>> = {
      ArrowLeft: { x: place(item.x - step) },
      ArrowRight: { x: place(item.x + step) },
      ArrowUp: { y: place(item.y - step) },
      ArrowDown: { y: place(item.y + step) },
    };
    const patch = moves[event.key];
    if (patch) change(index, patch);
    else if (event.key === 'Enter' || event.key === ' ') {
      if (index === texts.length) setPanel(post ? 'post' : 'work');
      else write(index);
    } else if (event.key === 'Delete' || event.key === 'Backspace') remove(index);
    else return;
    event.preventDefault();
  };

  const error = failed || (save.isError ? save.error.message : '');
  const lasts = story
    ? 'строк не змінюється'
    : premium && !behalf
      ? 'видно 48 годин'
      : 'видно 24 години';
  const tools = [
    {
      name: 'Текст',
      icon: Type,
      on: texts.length > 0,
    },
    {
      name: media ? 'Замінити' : 'Фото',
      label: media ? 'Замінити фото' : 'Фото',
      icon: ImagePlus,
      on: Boolean(media),
      file: true,
    },
    { name: 'Твір', icon: BookOpen, on: Boolean(work), panel: 'work' as const },
    { name: 'Підпис', icon: Captions, on: Boolean(caption), panel: 'caption' as const },
    { name: 'Лінк', label: 'Посилання', icon: Link2, on: Boolean(address), panel: 'link' as const },
    { name: 'Вигляд', icon: Palette, on: frame !== '', panel: 'look' as const },
  ];

  // Out of the page's own markup, as the viewer is: the preview must not take the page's styles.
  return createPortal(
    <dialog
      ref={ref}
      className="st-editor"
      // The colours of the night whatever the site wears: a story is looked at in the dark.
      data-theme="dark"
      aria-label={story ? 'Редагувати історію' : 'Нова історія'}
      onCancel={(event) => {
        event.preventDefault();
        back();
      }}
      onClose={close}
      {...given}
    >
      <div className="st-easel">
        <div
          ref={stage}
          className={`st-preview-stage is-${background} ${held ? 'is-held' : ''}`}
          role="group"
          aria-label="Історія"
          {...hands}
        >
          <StoryGlow media={media} />
          <StoryFrame frame={frame} />
          <StoryCanvas
            media={media}
            texts={texts}
            link={link && address ? { url: address, label: link.label } : null}
            edit={{ hidden: writing?.index ?? null, held: held?.index ?? null, onKey: onTextKey }}
            card={
              post
                ? {
                    face: <PostFace post={post} />,
                    place: card,
                    label: `Картка: допис, ${post.author.alias}`,
                  }
                : work
                  ? { face: <WorkFace work={work} />, place: card, label: `Картка: ${work.title}` }
                  : null
            }
          >
            {caption ? (
              <p className="st-caption" data-part="caption">
                {caption}
              </p>
            ) : null}
          </StoryCanvas>
          {held?.centred.x ? <span className="st-guide is-upright" aria-hidden="true" /> : null}
          {held?.centred.y ? <span className="st-guide" aria-hidden="true" /> : null}
          {held ? (
            <span className={`st-bin ${held.binned ? 'is-ready' : ''}`} aria-hidden="true">
              <Trash2 size={22} />
            </span>
          ) : null}
          {empty && !sending ? (
            <div className="st-empty">
              <Feather aria-hidden="true" size={34} strokeWidth={1.4} />
              <p>
                <strong>Чиста сторінка</strong>
                Торкнись, щоб написати
              </p>
              <button type="button" className="st-glass" onClick={() => picker.current?.click()}>
                <Images aria-hidden="true" size={19} /> Додати фото
              </button>
            </div>
          ) : null}
          {sending ? (
            <p className="st-sending" role="status">
              <LoaderCircle aria-hidden="true" size={18} />
              Завантажуємо фото…
            </p>
          ) : null}
          {media && !held && !sending ? (
            <button
              type="button"
              className="st-glass st-drop"
              aria-label="Прибрати фото"
              onClick={dropMedia}
            >
              <Trash2 aria-hidden="true" size={18} />
            </button>
          ) : null}
        </div>
      </div>

      <header className="st-editor-head">
        <button type="button" className="st-round" aria-label="Закрити" onClick={back}>
          <X aria-hidden="true" size={22} />
        </button>
        <div>
          <h2>{behalf ? behalf.name : story ? 'Твоя історія' : 'Нова історія'}</h2>
          <p>
            {behalf ? 'від імені спільноти · ' : ''}
            {lasts}
          </p>
        </div>
      </header>

      <div className="st-rail" role="toolbar" aria-label="Що додати">
        {tools.map(({ name, label, icon: Icon, on, file, panel: opens }) => (
          <button
            key={opens ?? label ?? name}
            type="button"
            aria-label={label}
            aria-expanded={opens ? panel === opens : undefined}
            className={on ? 'is-on' : ''}
            onClick={() => {
              if (opens) open(opens);
              else if (file) picker.current?.click();
              else write(null);
            }}
          >
            <span>
              <Icon aria-hidden="true" size={22} strokeWidth={1.7} />
            </span>
            {name}
          </button>
        ))}
        <input
          ref={picker}
          type="file"
          hidden
          aria-label="Файл історії"
          accept={FILES.join(',')}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            void choose(file);
          }}
        />
      </div>

      <div className="st-side">
        {panel === 'look' ? (
          <Panel title="Вигляд" onClose={back}>
            <LookPanel
              background={background}
              frame={frame}
              photo={media?.content_type.startsWith('image/') ?? false}
              things={things}
              onPick={(picked) => {
                setChanged(true);
                if (picked.background !== undefined) setBackground(picked.background);
                if (picked.frame !== undefined) setFrame(picked.frame);
              }}
            />
          </Panel>
        ) : panel === 'post' ? (
          <Panel title="Картка допису" onClose={back} onRemove={dropCard}>
            <CardPanel
              onCentre={() => {
                setChanged(true);
                setCard(CARD);
              }}
            />
          </Panel>
        ) : panel === 'work' ? (
          <Panel title="Твір" onClose={back} onRemove={work ? dropCard : undefined}>
            <WorkPanel
              work={work}
              onPick={(picked) => {
                setChanged(true);
                setWork(picked);
                setPost(null);
                if (!work) setCard(CARD);
                setPanel(null);
              }}
            />
          </Panel>
        ) : panel === 'caption' ? (
          <Panel title="Підпис" onClose={back}>
            <CaptionPanel
              value={caption}
              onChange={(value) => {
                setChanged(true);
                setCaption(value);
              }}
            />
          </Panel>
        ) : panel === 'link' && link ? (
          <Panel
            title="Посилання"
            onClose={back}
            onRemove={
              link.url
                ? () => {
                    setChanged(true);
                    setLink(null);
                    setPanel(null);
                  }
                : undefined
            }
          >
            <LinkPanel
              link={link}
              wrong={wrong}
              onChange={(value) => {
                setChanged(true);
                setLink(value);
              }}
            />
          </Panel>
        ) : (
          <ul className="st-tips">
            <li>Клацни на історії, щоб написати, або на напис, щоб змінити його.</li>
            <li>Тягни напис мишею, коліщатком міняй розмір, із Shift — нахил.</li>
            <li>Фото можна перетягнути сюди або вставити з буфера.</li>
          </ul>
        )}
      </div>

      <footer className="st-editor-foot">
        {error ? (
          <p className="st-toast is-wrong" role="alert">
            {error}
          </p>
        ) : removed ? (
          <p className="st-toast" role="status">
            {removed.what}
            <button
              type="button"
              onClick={() => {
                removed.back();
                setRemoved(null);
              }}
            >
              <Undo2 aria-hidden="true" size={16} /> Повернути
            </button>
          </p>
        ) : missing && !panel ? (
          <Unlock key={missing.id} item={missing} />
        ) : !content && (caption || address) ? (
          <p className="st-toast" role="status">
            Додай ще напис, фото або твір.
          </p>
        ) : null}
        <button
          type="button"
          className="st-gold"
          disabled={!content || wrong || Boolean(missing) || save.isPending || sending}
          onClick={publish}
        >
          {save.isPending ? (
            <LoaderCircle aria-hidden="true" size={19} className="st-spin" />
          ) : (
            <Send aria-hidden="true" size={18} />
          )}
          {story ? 'Зберегти' : 'Опублікувати'}
        </button>
      </footer>

      {writing ? (
        <TextStudio
          ref={studio}
          item={writing.item}
          frame={writing.frame}
          things={things}
          onDone={written}
        />
      ) : null}
      {leaving ? (
        <div className="st-leave" role="alertdialog" aria-label="Вийти без збереження?">
          <div>
            <h3>{story ? 'Вийти без змін?' : 'Відкинути історію?'}</h3>
            <p>
              {story
                ? 'Історія лишиться такою, як була.'
                : 'Чернетки не зберігаються: усе, що тут є, зникне.'}
            </p>
            <button
              type="button"
              className="st-gold"
              onClick={() => {
                setLeaving(false);
              }}
            >
              Продовжити
            </button>
            <button type="button" className="st-quiet is-wrong" onClick={close}>
              {story ? 'Вийти' : 'Відкинути'}
            </button>
          </div>
        </div>
      ) : null}
    </dialog>,
    document.body,
  );
}
