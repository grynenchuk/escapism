"""What every service letter says and how it looks. A new letter is one entry in `LETTERS`.

Each goes out as plain text and as HTML with the same words. The HTML has no pictures, no outside files and
nothing that reports back whether it was opened.
"""

from dataclasses import dataclass
from enum import StrEnum
from html import escape


class LetterKind(StrEnum):
    VERIFY_EMAIL = "verify_email"
    RESET_PASSWORD = "reset_password"
    WELCOME = "welcome"
    PASSWORD_CHANGED = "password_changed"
    TEST = "test"


@dataclass(frozen=True)
class Template:
    label: str  # for administrators
    subject: str
    heading: str
    paragraphs: tuple[str, ...]
    button: str
    path: str
    # Why the letter came and what to do if it should not have.
    footnote: str


LETTERS: dict[LetterKind, Template] = {
    LetterKind.VERIFY_EMAIL: Template(
        "Підтвердження адреси",
        "Підтверди свою адресу",
        "Лишився один крок",
        (
            "Вітаємо в Escapism! Підтвердь, що ця адреса твоя, і ми зможемо повернути тобі доступ, "
            "якщо забудеш пароль.",
            "Посилання діє три дні.",
        ),
        "Підтвердити адресу",
        "/verify-email",
        "Якщо ти не реєструєшся в Escapism, просто видали цей лист.",
    ),
    LetterKind.RESET_PASSWORD: Template(
        "Скидання пароля",
        "Новий пароль для Escapism",
        "Задай новий пароль",
        (
            "Для твого облікового запису попросили новий пароль.",
            "Посилання діє одну годину й лише один раз. Після зміни всі пристрої доведеться "
            "під’єднати знову.",
        ),
        "Задати новий пароль",
        "/reset-password",
        "Якщо це був не твій запит, нічого не роби: старий пароль лишиться чинним.",
    ),
    LetterKind.WELCOME: Template(
        "Вітання",
        "Ласкаво просимо до Escapism",
        "Тепер ти вдома",
        (
            "Адресу підтверджено, дякуємо!",
            "Можна почати з малого: прочитати щось під настрій, лишити відгук автору або викласти "
            "перший текст. На сторінці нагород уже чекають щоденні Іскорки й завдання місяця.",
        ),
        "Почати читати",
        "/read",
        "Це єдиний вітальний лист, розсилок ми не робимо.",
    ),
    LetterKind.PASSWORD_CHANGED: Template(
        "Пароль змінено",
        "Пароль до Escapism змінено",
        "Пароль змінено",
        (
            "Пароль твого облікового запису щойно змінили, інші пристрої від’єднано.",
            "Якщо це твоя дія, більше нічого робити не треба.",
        ),
        "Це зроблено без мене",
        "/forgot-password",
        "Якщо пароль змінили без тебе, задай новий за кнопкою вище й напиши нам.",
    ),
    LetterKind.TEST: Template(
        "Пробний лист",
        "Пробний лист від Escapism",
        "Пошта працює",
        ("Якщо ти це читаєш, сервер надсилає листи.",),
        "Відкрити Escapism",
        "/",
        "Лист надіслано з адміністрування на прохання адміністратора.",
    ),
}


def text_of(template: Template, alias: str, link: str) -> str:
    """The link stands on a line of its own, so every mail program can open it whole."""
    lines = [f"{alias}, вітаємо!", *template.paragraphs, f"{template.button}:\n{link}", template.footnote]
    return "\n\n".join([*lines, "Escapism"]) + "\n"


def html_of(template: Template, alias: str, link: str) -> str:
    address = escape(link, quote=True)
    body = "".join(
        f'<p style="margin:0 0 16px;font-size:17px;line-height:1.6">{escape(one)}</p>'
        for one in (f"{alias}, вітаємо!", *template.paragraphs)
    )
    return f"""<!doctype html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>{escape(template.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4efe6;color:#26211c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4efe6">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"
 style="max-width:560px;background:#fffdf8;border:1px solid #ded5c5;border-top:4px solid #a63d2f">
<tr><td style="padding:32px;font-family:Georgia,'Times New Roman',serif">
<p style="margin:0 0 24px;font-size:14px;letter-spacing:2px;color:#a63d2f">ESCAPISM</p>
<h1 style="margin:0 0 20px;font-size:28px;line-height:1.2;font-weight:normal">{escape(template.heading)}</h1>
{body}
<p style="margin:28px 0">
<a href="{address}" style="display:inline-block;padding:14px 26px;background:#a63d2f;color:#fffdf8;
font-size:17px;text-decoration:none">{escape(template.button)}</a></p>
<p style="margin:0 0 8px;font-size:14px;line-height:1.5;color:#6b6257">
Кнопка не працює? Відкрий це посилання:</p>
<p style="margin:0 0 24px;font-size:14px;line-height:1.5;word-break:break-all">
<a href="{address}" style="color:#a63d2f">{address}</a></p>
<p style="margin:0;padding-top:16px;border-top:1px solid #ded5c5;font-size:14px;line-height:1.5;
color:#6b6257">
{escape(template.footnote)}</p>
</td></tr></table>
</td></tr></table>
</body>
</html>
"""
