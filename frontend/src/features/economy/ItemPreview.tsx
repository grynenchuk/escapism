import './economy.css';

import { type CSSProperties, useEffect } from 'react';

import { Avatar } from '@/features/shell/AppShell';

import type { Design } from './api';
import { backdrop } from './backgrounds';
import { BadgeMark, coverStyle } from './Cosmetics';
import { type PaperValue, sheetStyle } from './paper';
import { family, loadFace } from './fonts';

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
      return <ThemeSample value={item.value as Record<string, string>} />;
    case 'accent':
      return <AccentSample value={item.value as { light: string; dark: string }} />;
    case 'font':
      return <FontSample value={item.value as { interface: string; display: string }} />;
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
          <span className="eco-preview-name">
            {name}
            <BadgeMark design={item} size={26} />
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
    default:
      // Frames, emblems and effects are shown on an avatar, lit like an exhibit on a stage.
      return (
        <span className="eco-preview eco-stage" data-category={item.category}>
          <Avatar name={name} size="lg" appearance={{ [item.category]: item.slug }} />
        </span>
      );
  }
}

function ThemeSample({ value }: { value: Record<string, string> }) {
  return (
    <span
      className="eco-preview eco-sample"
      style={{ background: value['paper'], color: value['ink'] }}
      aria-hidden="true"
    >
      <span
        className="eco-sample-card"
        style={{ background: value['raised'], borderColor: value['rule'] }}
      >
        <strong>Заголовок</strong>
        <small style={{ color: value['ink_quiet'] }}>Рядок тексту</small>
        <span style={{ background: value['margin'], color: value['on_margin'] }}>Читати</span>
      </span>
    </span>
  );
}

function AccentSample({ value }: { value: { light: string; dark: string } }) {
  return (
    <span className="eco-preview eco-accents" aria-hidden="true">
      <span style={{ background: '#fbfcfd' }}>
        <b style={{ background: value.light, color: '#ffffff' }}>Аа</b>
      </span>
      <span style={{ background: '#121722' }}>
        <b style={{ background: value.dark, color: '#121722' }}>Аа</b>
      </span>
    </span>
  );
}

function FontSample({ value }: { value: { interface: string; display: string } }) {
  useEffect(() => {
    loadFace(value.interface);
    loadFace(value.display);
  }, [value.interface, value.display]);
  return (
    <span className="eco-preview eco-type" aria-hidden="true">
      <strong style={{ fontFamily: family(value.display) }}>Їжак і зорі</strong>
      <span style={{ fontFamily: family(value.interface) }}>Ґанок, де пишуть вірші</span>
    </span>
  );
}
