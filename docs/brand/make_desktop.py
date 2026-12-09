"""Оформление страницы версии для Windows (desktop/README.md): баннер, анимация, витрина, темы.

Запуск: node desktop/tools/shots.mjs desktop/build/shots   — снимки интерфейса (headless Edge)
        python docs/brand/make_desktop.py desktop/build/shots
Стиль тот же, что у главной страницы (make_brand.py, philosophy.md): одна неподвижная точка,
три цвета, коралловый — только там, куда смотрят.
"""
import json
import os
import sys

from PIL import Image, ImageDraw

from make_brand import BOLD, CORAL, INK, MONO, PAPER, SEMI, Canvas, card, rgba, word_ms

HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..', 'desktop', 'build', 'shots'))
THEME_BG = {'dark': (13, 13, 15), 'light': (247, 246, 242), 'sepia': (241, 231, 208)}
THEME_FG = {'dark': (236, 236, 234), 'light': (23, 23, 26), 'sepia': (58, 46, 34)}


def shot(name, crop=None):
    im = Image.open(os.path.join(SHOTS, name)).convert('RGB')
    if crop:  # crop — в CSS-пикселях окна 1280×800 (снимки сделаны с DPR 2)
        s = im.width / 1280
        im = im.crop(tuple(int(round(v * s)) for v in crop))
    return im


def window(c, x, y, w, img, theme='dark', title='RSVP Reader', shadow=True):
    """Окно Windows 11: заголовок в цвет темы (как красит его приложение), тонкая рамка, скругления."""
    bar = 30 * w / 900
    h = bar + w * img.height / img.width
    r = 9 * w / 900
    bg, fg = THEME_BG[theme], THEME_FG[theme]
    if shadow:
        lay, d = c.layer()
        for k in range(14, 0, -1):
            a = 0.022 * (15 - k) / 14
            d.rounded_rectangle([c.p(x - k), c.p(y - k + 10), c.p(x + w + k), c.p(y + h + k + 10)], radius=c.p(r + k), fill=(0, 0, 0, int(a * 255)))
        c.put(lay)
    lay, d = c.layer()
    d.rounded_rectangle([c.p(x), c.p(y), c.p(x + w), c.p(y + h)], radius=c.p(r), fill=bg + (255,))
    c.put(lay)
    body = img.resize((int(c.p(w)), int(c.p(h - bar))), Image.LANCZOS)
    m = Image.new('L', body.size, 0)
    md = ImageDraw.Draw(m)
    md.rounded_rectangle([0, -int(c.p(r)) * 2, body.width - 1, body.height - 1], radius=int(c.p(r)), fill=255)
    c.img.paste(body, (int(c.p(x)), int(c.p(y + bar))), m)
    lay, d = c.layer()
    s = w / 900
    # значок: тёмный квадрат с «словом» и коралловой буквой — как иконка exe
    ix, iy, isz = x + 12 * s, y + bar / 2, 13 * s
    d.rounded_rectangle([c.p(ix), c.p(iy - isz / 2), c.p(ix + isz), c.p(iy + isz / 2)], radius=c.p(3 * s), fill=(18, 18, 21, 255),
                        outline=rgba(PAPER, 0.18) if theme == 'dark' else None, width=max(1, int(c.p(0.6))))
    for a, b, col in ((0.16, 0.42, PAPER), (0.45, 0.55, CORAL), (0.58, 0.84, PAPER)):
        d.rectangle([c.p(ix + isz * a), c.p(iy - isz * 0.1), c.p(ix + isz * b), c.p(iy + isz * 0.1)], fill=col + (255,))
    c.text(d, ix + isz + 8 * s, iy + 3.6 * s, title, SEMI, 10 * s, rgba(fg, 0.85))
    # кнопки окна: свернуть, развернуть, закрыть
    gx = x + w - 20 * s
    for k, kind in enumerate(('close', 'max', 'min')):
        cx = gx - k * 40 * s
        g = 4.2 * s
        col = rgba(fg, 0.7)
        if kind == 'min':
            c.line(d, cx - g, iy, cx + g, iy, col, 0.9 * s)
        elif kind == 'max':
            d.rounded_rectangle([c.p(cx - g), c.p(iy - g), c.p(cx + g), c.p(iy + g)], radius=c.p(1.2 * s), outline=col, width=max(1, int(c.p(0.9 * s))))
        else:
            c.line(d, cx - g, iy - g, cx + g, iy + g, col, 0.9 * s)
            c.line(d, cx - g, iy + g, cx + g, iy - g, col, 0.9 * s)
    d.rounded_rectangle([c.p(x), c.p(y), c.p(x + w), c.p(y + h)], radius=c.p(r), outline=rgba(PAPER, 0.16), width=max(1, int(c.p(0.8))))
    c.put(lay)
    return h


# ---------------------------------------------------------------------------------------
# Баннер: слева — название и три измерения, справа — окно читалки
# ---------------------------------------------------------------------------------------

def hero(path_out):
    W, H, K = 1280, 640, 2
    c = Canvas(W, H, K)
    M = 64
    lay, d = c.layer()
    c.text(d, M, 120, 'RSVP Reader', SEMI, 40, rgba(PAPER, 1))
    c.text(d, M, 166, 'для Windows', SEMI, 40, rgba(PAPER, 0.38))
    c.text(d, M + 1, 204, 'ПО ОДНОМУ СЛОВУ  ·  НА БОЛЬШОМ ЭКРАНЕ', MONO, 10.5, rgba(PAPER, 0.5), tracking=1.6)
    # измерения — как пометки в атласе: число крупно, подпись мелко
    facts = [('1', 'МБ', 'ОДИН EXE, БЕЗ УСТАНОВКИ ЗАВИСИМОСТЕЙ'), ('0', 'МС', 'ДРЕЙФ ТЕМПА: ЧАСЫ ПО PERFORMANCE.NOW'),
             ('6', '', 'ФОРМАТОВ: TXT EPUB FB2 PDF HTML ZIP')]
    y = 330
    for num, unit, cap in facts:
        c.line(d, M, y - 44, M + 300, y - 44, rgba(PAPER, 0.10), 1)
        c.text(d, M, y, num, BOLD, 34, rgba(PAPER, 0.95))
        if unit:
            c.text(d, M + c.width(BOLD, 34, num) + 6, y, unit, MONO, 11, rgba(PAPER, 0.5), tracking=1.2)
        c.text(d, M + 70, y - 6, cap, MONO, 8.5, rgba(PAPER, 0.42), tracking=1.1)
        y += 78
    c.text(d, M, H - 46, 'FIG. 1   ОКНО ЧИТАЛКИ · ТЕКСТ ВОКРУГ СЛОВА', MONO, 8.5, rgba(PAPER, 0.40), tracking=1.2)
    c.put(lay)
    img = shot('frames/05.png', (0, 0, 1280, 760))
    window(c, 470, 92, 746, img)
    out = c.done((W * 2, H * 2))
    card(out, 36).save(path_out, optimize=True)
    out.resize((W, H), Image.LANCZOS).save(path_out.replace('.png', '-social.png'), optimize=True)


# ---------------------------------------------------------------------------------------
# Анимация: окно во время чтения — панели спрятаны, абзац ниже подсвечивает текущее слово
# ---------------------------------------------------------------------------------------

def reading_gif(path_out):
    words = json.load(open(os.path.join(SHOTS, 'frames', 'words.json'), encoding='utf-8'))
    W, H = 960, 560
    frames, durs = [], []
    for i, w in enumerate(words):
        c = Canvas(W, H, 1)
        img = shot('frames/%02d.png' % i, (40, 70, 1240, 700))
        window(c, 40, 34, W - 80, img, shadow=False)
        frames.append(c.done((W, H)))
        durs.append(word_ms(w, 300))
    durs[-1] = 1400

    def ramp(a, b, n):
        return [tuple(int(round(a[j] + (b[j] - a[j]) * t / (n - 1))) for j in range(3)) for t in range(n)]
    colors = ramp(INK, PAPER, 120) + ramp(INK, CORAL, 100) + ramp(PAPER, CORAL, 34)[1:-1]
    flat = [v for col in colors for v in col]
    flat += [255, 0, 255] * (256 - len(colors))
    pal = Image.new('P', (1, 1))
    pal.putpalette(flat)
    q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
    TR = 255
    corner = card(Image.new('RGB', (W, H)), 18).getchannel('A').point(lambda v: 255 if v >= 128 else 0)
    hole = Image.new('P', (W, H), TR)
    for f in q:
        f.paste(hole, (0, 0), corner.point(lambda v: 255 - v))
    q[0].save(path_out, save_all=True, append_images=q[1:], duration=durs, loop=0, optimize=False, disposal=1, transparency=TR)


# ---------------------------------------------------------------------------------------
# Витрина: библиотека и настройки позади, читалка впереди
# ---------------------------------------------------------------------------------------

def showcase(path_out):
    W, H, K = 1200, 760, 2
    c = Canvas(W, H, K)
    window(c, 48, 48, 540, shot('library.png', (0, 0, 1280, 760)))
    window(c, 612, 48, 540, shot('settings.png', (0, 0, 1280, 760)))
    window(c, 250, 214, 700, shot('reader.png'))
    lay, d = c.layer()
    y = H - 34
    c.text(d, 48, y, 'БИБЛИОТЕКА', MONO, 9.5, rgba(PAPER, 0.45), tracking=1.8)
    c.text(d, W / 2, y, 'ЧИТАЛКА НА ПАУЗЕ', MONO, 9.5, rgba(PAPER, 0.45), anchor='ms', tracking=1.8)
    c.text(d, W - 48, y, 'НАСТРОЙКИ И КЛАВИШИ', MONO, 9.5, rgba(PAPER, 0.45), anchor='rs', tracking=1.8)
    c.put(lay)
    card(c.done((W * 2, H * 2)), 36).save(path_out, optimize=True)


# ---------------------------------------------------------------------------------------
# Темы: одно и то же слово в трёх окнах; заголовок окна красится под тему
# ---------------------------------------------------------------------------------------

def themes(path_out):
    W, H, K = 1200, 210, 2
    c = Canvas(W, H, K)
    ww, gap = 352, 24
    x0 = (W - 3 * ww - 2 * gap) / 2
    names = {'dark': 'ТЁМНАЯ', 'light': 'СВЕТЛАЯ', 'sepia': 'СЕПИЯ'}
    files = {'dark': 'dark.png', 'light': 'light.png', 'sepia': 'sepia.png'}
    for k, t in enumerate(('dark', 'light', 'sepia')):
        x = x0 + k * (ww + gap)
        h = window(c, x, 36, ww, shot(files[t], (130, 80, 1150, 365)), theme=t, shadow=False)
        lay, d = c.layer()
        c.text(d, x + ww / 2, 36 + h + 34, names[t], MONO, 9.5, rgba(PAPER, 0.45), anchor='ms', tracking=1.8)
        c.put(lay)
    card(c.done((W * 2, H * 2)), 36).save(path_out, optimize=True)


if __name__ == '__main__':
    what = sys.argv[2:] or ['hero', 'gif', 'showcase', 'themes']
    if 'hero' in what:
        hero(os.path.join(HERE, 'desktop-hero.png'))
        print('desktop-hero.png')
    if 'gif' in what:
        reading_gif(os.path.join(HERE, 'desktop-reading.gif'))
        print('desktop-reading.gif')
    if 'showcase' in what:
        showcase(os.path.join(HERE, 'desktop-showcase.png'))
        print('desktop-showcase.png')
    if 'themes' in what:
        themes(os.path.join(HERE, 'desktop-themes.png'))
        print('desktop-themes.png')
