import './economy.css';

import { type CSSProperties, useEffect } from 'react';

import { Avatar } from '@/features/shell/AppShell';

import type { Design } from './api';
import { backdrop } from './backgrounds';
import { BadgeMark } from './Badge';
import { Bookplate, coverStyle } from './Cosmetics';
import { MiniPage } from './MiniPage';
import { type PaperValue, sheetStyle } from './paper';
import { family, loadFace } from './fonts';
import { StorySample, type StoryThing } from './StorySample';

/** A small picture of what an item does, drawn from the item itself unless a picture was uploaded. */
export function ItemPreview({ item, name = 'Ти' }: { item: Design; name?: string | undefined }) {
  if (item.preview_url && item.category !== 'background')
    return (
      <span className="eco-preview">
        <img src={item.preview_url} alt="" loading="lazy" />
      </span>
    );

  switch (item.category) {
    case 'theme':
      return <MiniPage look={{ theme: item }} title="Заголовок" line="Рядок тексту під ним." />;
    case 'style':
      return <MiniPage look={{ style: item }} title="Заголовок" line="Рядок тексту під ним." />;
    case 'accent':
      return <AccentSample value={item.value as unknown as AccentValue} />;
    case 'font':
      return <FontSample value={item.value as unknown as FontValue} />;
    case 'background': {
      const drawn = backdrop(item.value, item.preview_url);
      return (
        <span
          className="eco-preview eco-preview-bg"
          data-motion={drawn?.motion}
          style={
            drawn
              ? ({
                  backgroundImage: drawn.image,
                  backgroundSize:
                    drawn.motion === 'drift' && drawn.size === 'auto' ? '170% 170%' : drawn.size,
                  backgroundPosition: 'center bottom',
                  '--overlay': drawn.overlay ?? 'none',
                  '--overlay-size': drawn.overlaySize ?? 'auto',
                } as CSSProperties)
              : undefined
          }
        >
          <span className="eco-preview-lines" aria-hidden="true" />
        </span>
      );
    }
    case 'badge':
      return (
        <span className="eco-preview">
          <span className="eco-preview-name is-badge">
            {name}
            <BadgeMark design={item} size={40} />
          </span>
        </span>
      );
    case 'paper': {
      const value = item.value as unknown as PaperValue;
      return (
        <span className="eco-preview" aria-hidden="true">
          <span className="paper-stand">
            <span className="paper-sample" data-texture={value.texture} style={sheetStyle(value)}>
              <strong>Вечір</strong>
              <p>
                Ліхтар запалює вікно,
                <br />
                і тиша сходить на папір,
                <br />
                мов перший сніг.
              </p>
            </span>
          </span>
        </span>
      );
    }
    case 'cover':
      return <span className="eco-preview" style={coverStyle(item)} />;
    case 'story':
      return <StorySample value={item.value as unknown as StoryThing} />;
    case 'bookplate':
      return (
        <span className="eco-preview">
          <Bookplate design={item} name={name} />
        </span>
      );
    default:
      // Frames, emblems and effects are shown on an avatar, lit like an exhibit on a stage.
      return (
        <span className="eco-preview eco-stage" data-category={item.category}>
          <Avatar name={name} size="lg" appearance={{ [item.category]: item.slug }} />
        </span>
      );
  }
}

interface AccentValue {
  light: string;
  dark: string;
  light_second?: string;
  dark_second?: string;
}

function AccentSample({ value }: { value: AccentValue }) {
  const colours = (one: string, two = one) => ({ '--one': one, '--two': two }) as CSSProperties;
  return (
    <span className="eco-preview eco-accents" aria-hidden="true">
      <span style={{ background: '#fbfcfd' }}>
        <b style={{ ...colours(value.light, value.light_second), color: '#ffffff' }}>Аа</b>
      </span>
      <span style={{ background: '#121722' }}>
        <b style={{ ...colours(value.dark, value.dark_second), color: '#121722' }}>Аа</b>
      </span>
    </span>
  );
}

interface FontValue {
  interface: string;
  display: string;
  reading: string;
  title?: string;
}

/** A title, a verse and a line of the interface: the three places a font changes. */
function FontSample({ value }: { value: FontValue }) {
  useEffect(() => {
    for (const face of [value.interface, value.display, value.reading]) loadFace(face);
  }, [value.interface, value.display, value.reading]);
  return (
    <span className="eco-preview eco-type" data-set={value.title} aria-hidden="true">
      <strong style={{ fontFamily: family(value.display) }}>Їжак і зорі</strong>
      <span className="eco-type-verse" style={{ fontFamily: family(value.reading) }}>
        Ґанок, де пишуть вірші
      </span>
      <span style={{ fontFamily: family(value.interface) }}>Читати · Зберегти</span>
    </span>
  );
}
