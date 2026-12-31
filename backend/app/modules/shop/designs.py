"""What an item of each category may look like.

Values are data, never style sheets: colours must be hex, pictures and fonts come from fixed lists, so
an item cannot load anything from elsewhere or make the site unreadable.
"""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from app.core.errors import Invalid
from app.modules.shop.models import Category

Colour = Annotated[str, Field(pattern=r"^#[0-9a-f]{6}$")]
Face = Literal[
    "commissioner",
    "literata",
    "alegreya",
    "manrope",
    "nunito",
    "lora",
    "playfair",
    "unbounded",
    "comfortaa",
    "jetbrains",
    "cormorant",
    "oldstandard",
    "yeseva",
    "poiret",
    "marck",
    "caveat",
    "pacifico",
    "amatic",
    "balsamiq",
    "oswald",
    "russo",
    "ruslan",
    "pixel",
    "ebgaramond",
    "philosopher",
    "kurale",
    "forum",
    "neucha",
    "badscript",
    "lobster",
]
Icon = Literal[
    "feather",
    "star",
    "moon",
    "sun",
    "flame",
    "crown",
    "sparkles",
    "heart",
    "book",
    "leaf",
    "anchor",
    "gem",
    "ghost",
    "cat",
    "bird",
    "key",
    "compass",
    "coffee",
    "cloud",
    "snowflake",
    "flower",
    "zap",
    "eye",
    "clover",
    "rocket",
    "music",
    "palette",
    "wand",
    "trophy",
    "rainbow",
    "mountain",
    "infinity",
    "diamond",
    "origami",
]

# Badges of the old site also use these; icons.ts draws them.
BadgeIcon = (
    Icon
    | Literal[
        "flag",
        "sparkle",
        "keyboard",
        "rose",
        "clef",
        "note",
        "drama",
        "frame",
        "house",
        "whale",
        "mail",
        "rabbit",
        "bot",
        "satellite",
        "mushroom",
        "dragon",
        "swan",
        "orbit",
        "tv",
        "notebook",
        "trees",
        "tree",
        "sprout",
        "butterfly",
        "planet",
        "eclipse",
        "library",
    ]
)


def luminance(colour: str) -> float:
    def channel(at: int) -> float:
        value = int(colour[at : at + 2], 16) / 255
        return value / 12.92 if value <= 0.04045 else float(((value + 0.055) / 1.055) ** 2.4)

    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)


def contrast(one: str, two: str) -> float:
    light, dark = sorted((luminance(one), luminance(two)), reverse=True)
    return (light + 0.05) / (dark + 0.05)


def _readable(pairs: list[tuple[str, str, str, float]]) -> None:
    for name, front, back, minimum in pairs:
        if contrast(front, back) < minimum:
            raise ValueError(f"Замало контрасту: {name}.")


Glyph = Literal[
    "🦊",
    "🐺",
    "🦉",
    "🐈",
    "🐉",
    "🦄",
    "🦋",
    "🐙",
    "🌙",
    "🌻",
    "🍄",
    "👻",
    "🧙",
    "🧚",
    "🪐",
    "🔮",
    "🦢",
    "🐳",
    "🦔",
    "🐝",
    "🐸",
    "🐢",
    "🦌",
    "🦝",
    "🐼",
    "🍁",
    "🍓",
    "☕",
    "📚",
    "🌵",
]


class _Design(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Theme(_Design):
    mode: Literal["light", "dark"]
    paper: Colour
    raised: Colour
    ink: Colour
    ink_quiet: Colour
    rule: Colour
    field: Colour
    margin: Colour
    on_margin: Colour
    success: Colour
    warning: Colour
    # A second main colour: buttons, titles and lines then run from `margin` to it.
    second: Colour | None = None

    @model_validator(mode="after")
    def readable(self) -> "Theme":
        pairs: list[tuple[str, str, str, float]] = [
            (name, getattr(self, name), getattr(self, back), 4.5)
            for name in ("ink", "ink_quiet", "margin", "success", "warning")
            for back in ("paper", "raised")
        ]
        pairs.append(("on_margin", self.on_margin, self.margin, 4.5))
        pairs.append(("field", self.field, self.paper, 3))
        if self.second:
            pairs += [("second", self.second, back, 4.5) for back in (self.paper, self.raised)]
            pairs.append(("second", self.on_margin, self.second, 4.5))
        _readable(pairs)
        return self


class Accent(_Design):
    """A second colour that can be combined with any theme: one for light pages and one for dark."""

    light: Colour
    dark: Colour
    # What the colour runs into, for accents that are a gradient.
    light_second: Colour | None = None
    dark_second: Colour | None = None

    @model_validator(mode="after")
    def readable(self) -> "Accent":
        if (self.light_second is None) != (self.dark_second is None):
            raise ValueError("Другий колір потрібен і для світлої, і для темної теми.")
        for light, dark in ((self.light, self.dark), (self.light_second, self.dark_second)):
            if light and dark:
                _readable(
                    [
                        ("light", light, "#fbfcfd", 4.5),
                        ("light", "#ffffff", light, 4.5),
                        ("dark", dark, "#121722", 4.5),
                    ]
                )
        return self


class Font(_Design):
    interface: Face
    display: Face
    reading: Face
    # How titles are set, besides their face.
    title: Literal["plain", "italic", "caps", "bold", "airy"] = "plain"


class Style(_Design):
    """The shape of everything on the page: corners, lines, shadows and buttons (styles/shape.css)."""

    shape: Literal[
        "classic",
        "soft",
        "airy",
        "stitched",
        "comic",
        "vivid",
        "glass",
        "neon",
        "gilded",
        "index",
        "airmail",
        "arch",
    ]


class Background(_Design):
    # A mesh is several soft lights of the item's colours; it slowly drifts when `motion` is set.
    kind: Literal["plain", "gradient", "mesh", "texture", "art", "image"]
    colours: list[Colour] = Field(default_factory=list, max_length=4)
    pattern: (
        Literal[
            "dots",
            "grid",
            "lines",
            "grain",
            "diagonal",
            "cross",
            "hex",
            "checks",
            "confetti",
            "hearts",
            "letters",
            "embroidery",
            "damask",
            "leaves",
            "snowflakes",
            "moons",
            "quills",
        ]
        | None
    ) = None
    art: (
        Literal[
            "dawn",
            "constellation",
            "waves",
            "peaks",
            "aurora",
            "nebula",
            "sakura",
            "rain",
            "city",
            "forest",
            "ocean",
            "galaxy",
            "bookshelf",
            "lighthouse",
            "winter",
            "fireflies",
        ]
        | None
    ) = None
    motion: bool = False

    @model_validator(mode="after")
    def complete(self) -> "Background":
        if self.kind in ("gradient", "mesh") and len(self.colours) < 2:
            raise ValueError("Градієнту потрібні щонайменше два кольори.")
        if self.kind == "texture" and self.pattern is None:
            raise ValueError("Обери візерунок текстури.")
        if self.kind == "art" and self.art is None:
            raise ValueError("Обери малюнок.")
        return self


class Badge(_Design):
    icon: BadgeIcon
    shape: Literal["circle", "shield", "diamond", "seal", "hexagon", "star", "heart", "squircle"]
    colours: list[Colour] = Field(min_length=1, max_length=3)
    shine: bool = False
    # How the surface is drawn: plain colour, frosted glass, polished metal or a shifting hologram.
    finish: Literal["flat", "glass", "metal", "holo"] = "flat"


class Frame(_Design):
    style: Literal[
        "ring", "double", "dashed", "gradient", "glow", "neon", "holo", "gold", "aura", "orbit", "pearls"
    ]
    colours: list[Colour] = Field(min_length=1, max_length=3)


class ProfileIcon(_Design):
    icon: Icon


class Cover(_Design):
    pattern: Literal[
        "plain",
        "stripes",
        "stars",
        "waves",
        "arches",
        "aurora",
        "mesh",
        "petals",
        "grid",
        "rays",
        "books",
        "scales",
    ]
    colours: list[Colour] = Field(min_length=2, max_length=3)


class Paper(_Design):
    paper: Colour
    ink: Colour
    line: Colour
    texture: Literal["plain", "ruled", "grid", "dots", "grain"]
    edge: Literal["straight", "torn", "deckle", "burnt"]

    @model_validator(mode="after")
    def readable(self) -> "Paper":
        _readable([("ink", self.ink, self.paper, 7)])
        return self


class Avatar(_Design):
    """A medallion. The glyph names its emblem (emblems.ts), the colours its enamel."""

    glyph: Glyph
    colours: list[Colour] = Field(min_length=2, max_length=3)


class Effect(_Design):
    effect: Literal[
        "sparkle", "pulse", "float", "halo", "orbit", "glint", "embers", "aurora", "snow", "petals", "ripple"
    ]


class Bookplate(_Design):
    """An ex libris: the owner's mark, shown on their profile. The name on it is the person's own."""

    icon: Icon
    border: Literal["double", "arch", "stamp", "oval"]
    paper: Colour
    ink: Colour

    @model_validator(mode="after")
    def readable(self) -> "Bookplate":
        _readable([("ink", self.ink, self.paper, 7)])
        return self


# The frames sold for stories. One bought frames the owner's works as well.
FrameLook = Literal[
    "gold", "laurel", "stamp", "corners", "pearls", "lace", "arch", "deco", "vine", "moon", "frost", "silk"
]


class StoryThing(_Design):
    """What it looks like is drawn by the stories themselves (features/stories/stories.css)."""

    part: Literal["font", "background", "frame"]
    look: Literal[
        "letter",
        "poster",
        "tale",
        "manuscript",
        "starry",
        "aurora",
        "velvet",
        "gold",
        "laurel",
        "stamp",
        "corners",
        "pearls",
        "lace",
        "arch",
        "deco",
        "vine",
        "moon",
        "frost",
        "silk",
    ]


DESIGNS: dict[Category, type[_Design]] = {
    Category.THEME: Theme,
    Category.ACCENT: Accent,
    Category.FONT: Font,
    Category.STYLE: Style,
    Category.BACKGROUND: Background,
    Category.BADGE: Badge,
    Category.FRAME: Frame,
    Category.ICON: ProfileIcon,
    Category.COVER: Cover,
    Category.EFFECT: Effect,
    Category.PAPER: Paper,
    Category.AVATAR: Avatar,
    Category.BOOKPLATE: Bookplate,
    Category.STORY: StoryThing,
}


def check(category: Category, value: dict[str, Any]) -> dict[str, Any]:
    try:
        return DESIGNS[category].model_validate(value).model_dump(exclude_none=True)
    except ValidationError as error:
        first = error.errors()[0]
        where = ".".join(str(part) for part in first["loc"])
        message = str(first["msg"]).removeprefix("Value error, ")
        raise Invalid(f"Оформлення: {where + ': ' if where else ''}{message}", "bad_design") from error
