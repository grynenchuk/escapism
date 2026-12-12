# Design system

## Idea

The ruled margin of a Ukrainian school notebook. A faint burgundy hairline marks the margin at the top of the page
and fades out within the first screen, so it never runs beside the text being read. The text is to its right. To its left is what people write in margins: numbers, dates, an editor's remarks.

That is the only decoration. No paper texture, sepia, ornaments, or handwriting imitation.

## Rules

| | |
| --- | --- |
| Margin line | One per page: a 1 px hairline, burgundy at 30% (45% on wide screens), fading out within the first screen. Never repeated inside content |
| Margin notes | Short, and never the only place for something important. On narrow screens they move above the text |
| Colour | By role, from `styles/tokens.css`. Burgundy marks the line, the main action, and errors |
| Corners, shadows | 2 px corners. No shadows: layers differ by background or a thin rule |
| Cards | Only for things that can be picked up and moved. Lists are lists |
| Motion | State changes only. One exception, the home page: on arrival the margin line is drawn, the title is written in and underlined by an editor's pen, the notebook squares follow the pointer, and «Живий аркуш» writes out an excerpt (with a pause button). Nothing moves when the system asks for reduced motion |
| Touch targets | At least 44 × 44 px |

## Type

| Role | Font | Used for |
| --- | --- | --- |
| Display | Alegreya | Titles of works and pages |
| Reading | Literata | The works themselves. Kept from the current site |
| Interface | Commissioner | Everything else |

All three are open-licensed, served from our own domain, and include ї, і, є and ґ. The reader's other fonts (Lora,
Neucha, IBM Plex Mono) arrive with the reading settings in Phase 4.

## Themes

Light, dark, or following the system. The browser stores the choice under the same key as the current site, so people
keep it after the switch. `tokens.test.ts` checks the contrast of every colour used for text, buttons and input borders
in both themes.

## Voice

The interface addresses the reader as «ти», as the current site does. Buttons say what happens («Подати на розгляд»,
not «Надіслати»). Errors say what to do next. Empty places say what will be there.

## Components

`Button`, `ButtonLink`, `TextField`, `Notice`, `PageHeading`, `SheetRow`, `ThemeSwitch`. See all of them at `/design` in
development. Add a component to `shared/` when a second feature needs it, not before.
