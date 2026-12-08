"""Оформление README: баннер, анимация чтения, витрина телефон + браслет.

Запуск: python docs/brand/make_brand.py  (нужен Pillow; шрифты — Segoe UI из Windows и
IBM Plex Mono, путь к которому задаётся переменной PLEX_MONO).
Философия оформления — docs/brand/philosophy.md: одна неподвижная точка, три цвета,
коралловый — только там, куда смотрят.
"""
import math
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
WIN = os.path.join(os.environ.get('WINDIR', r'C:\Windows'), 'Fonts')
BOLD = os.path.join(WIN, 'segoeuib.ttf')
SEMI = os.path.join(WIN, 'seguisb.ttf')
LIGHT = os.path.join(WIN, 'segoeuil.ttf')
MONO = os.environ.get('PLEX_MONO', os.path.join(HERE, 'fonts', 'IBMPlexMono-Regular.ttf'))

INK = (11, 11, 11)          # #0B0B0B
PAPER = (242, 242, 239)     # #F2F2EF
CORAL = (255, 90, 90)       # #FF5A5A

LETTER = re.compile(r'[0-9A-Za-z\u00C0-\u024F\u0400-\u052F]')


def focus_index(word):
    """Опорная буква — как в приложении (src/utils/rsvp.js)."""
    lead = 0
    while lead < len(word) and not LETTER.match(word[lead]):
        lead += 1
    end = len(word)
    while end > lead and not LETTER.match(word[end - 1]):
        end -= 1
    n = end - lead
    if n == 0:
        return (len(word) - 1) // 2
    f = 0 if n <= 1 else 1 if n <= 5 else 2 if n <= 9 else 3 if n <= 13 else 4
    return lead + f


def card(img, radius):
    """Скруглённые прозрачные углы — на GitHub картинка ложится аккуратной карточкой в любой теме."""
    w, h = img.size
    big = Image.new('L', (w * 4, h * 4), 0)
    ImageDraw.Draw(big).rounded_rectangle([0, 0, w * 4 - 1, h * 4 - 1], radius=radius * 4, fill=255)
    out = img.convert('RGBA')
    out.putalpha(big.resize((w, h), Image.LANCZOS))
    return out


def rgba(c, a):
    return (c[0], c[1], c[2], max(0, min(255, int(round(a * 255)))))


class Canvas:
    """Холст в «единицах» макета; рисуем с запасом k раз и уменьшаем — чистое сглаживание."""

    def __init__(self, w, h, k, bg=INK):
        self.w, self.h, self.k = w, h, k
        self.img = Image.new('RGBA', (w * k, h * k), bg + (255,))
        self.fonts = {}

    def font(self, path, size):
        key = (path, size)
        if key not in self.fonts:
            self.fonts[key] = ImageFont.truetype(path, int(round(size * self.k)))
        return self.fonts[key]

    def layer(self):
        lay = Image.new('RGBA', self.img.size, (0, 0, 0, 0))
        return lay, ImageDraw.Draw(lay)

    def put(self, lay):
        self.img = Image.alpha_composite(self.img, lay)

    def p(self, v):
        return v * self.k

    def width(self, path, size, s):
        return self.font(path, size).getlength(s) / self.k

    def text(self, d, x, y, s, path, size, fill, anchor='ls', tracking=0.0):
        f = self.font(path, size)
        if not tracking:
            d.text((self.p(x), self.p(y)), s, font=f, fill=fill, anchor=anchor)
            return
        # разрядка: посимвольно, с выравниванием по левому/правому краю
        total = sum(f.getlength(ch) for ch in s) / self.k + tracking * (len(s) - 1)
        cx = x - total if anchor[0] == 'r' else x - total / 2 if anchor[0] == 'm' else x
        for ch in s:
            d.text((self.p(cx), self.p(y)), ch, font=f, fill=fill, anchor='l' + anchor[1])
            cx += f.getlength(ch) / self.k + tracking

    def rsvp_word(self, d, cx, baseline, word, path, size, alpha=1.0, focus_alpha=None):
        """Слово, у которого опорная буква стоит центром ровно на оси cx."""
        f = focus_index(word)
        before, mid, after = word[:f], word[f], word[f + 1:]
        wb = self.width(path, size, before)
        wm = self.width(path, size, mid)
        x0 = cx - wb - wm / 2
        fa = alpha if focus_alpha is None else focus_alpha
        if before:
            self.text(d, x0, baseline, before, path, size, rgba(PAPER, alpha))
        self.text(d, x0 + wb, baseline, mid, path, size, rgba(CORAL, fa))
        if after:
            self.text(d, x0 + wb + wm, baseline, after, path, size, rgba(PAPER, alpha))
        return x0, x0 + wb + wm + self.width(path, size, after)

    def x_height(self, path, size):
        b = self.font(path, size).getbbox('x', anchor='ls')
        return -b[1] / self.k

    def line(self, d, x1, y1, x2, y2, fill, w=1.0):
        d.line([(self.p(x1), self.p(y1)), (self.p(x2), self.p(y2))], fill=fill, width=max(1, int(round(w * self.k))))

    def done(self, scale_to):
        return self.img.convert('RGB').resize(scale_to, Image.LANCZOS)


# ---------------------------------------------------------------------------------------
# Баннер: слева — как глаз ходит по строкам, справа — одна точка, слово за словом
# ---------------------------------------------------------------------------------------

PARAGRAPH = ('Обычно взгляд прыгает по строке четыре или пять раз, иногда возвращается назад, '
             'а в конце строки делает длинный скачок к началу следующей. Каждый такой прыжок '
             'стоит времени и внимания, и к вечеру глаза устают сильнее, чем сам ум. Здесь '
             'слова приходят сами, одно за другим, в одну и ту же точку на экране.')


def scanpath_rows(c, x0, x1, y0, pitch, rows):
    """Строки «текста» как полоски по длинам настоящих слов."""
    unit = 5.6
    words = PARAGRAPH.split()
    out = []
    wi = 0
    for r in range(rows):
        y = y0 + r * pitch
        x = x0
        row = []
        while True:
            w = len(words[wi % len(words)]) * unit
            if x + w > x1 and row:
                break
            row.append((x, x + w))
            x += w + 7
            wi += 1
        out.append((y, row))
    return out


def hero(path_out, social_out):
    W, H, K = 1280, 640, 4
    c = Canvas(W, H, K)
    M = 64

    # --- заголовок -----------------------------------------------------------------------
    lay, d = c.layer()
    c.text(d, M, 84, 'RSVP Reader', SEMI, 34, rgba(PAPER, 1))
    c.text(d, M + 1, 112, 'ЧИТАЙТЕ В 2–3 РАЗА БЫСТРЕЕ  ·  ТЕЛЕФОН И БРАСЛЕТ', MONO, 10.5, rgba(PAPER, 0.5), tracking=1.6)
    c.put(lay)

    # --- fig. 1: строки и путь взгляда ----------------------------------------------------
    fx0, fx1 = M, 512
    rows = scanpath_rows(c, fx0, fx1, 196, 40, 9)
    lay, d = c.layer()
    for y, row in rows:
        for a, b in row:
            d.rounded_rectangle([c.p(a), c.p(y - 3.5), c.p(b), c.p(y + 3.5)], radius=c.p(3.5), fill=rgba(PAPER, 0.085))
    c.put(lay)

    # фиксации: 4–5 на строку, иногда шаг назад (регрессия)
    fixes = []
    for r, (y, row) in enumerate(rows):
        n = len(row)
        picks = sorted(set(int(round(t * (n - 1))) for t in ([0.06, 0.32, 0.58, 0.86] if r % 3 else [0.05, 0.27, 0.5, 0.74, 0.95])))
        pts = []
        for i, k in enumerate(picks):
            a, b = row[k]
            cx = a + (b - a) * (0.42 if i % 2 else 0.55)
            dur = 150 + ((r * 37 + i * 53) % 9) * 25          # условная длительность фиксации, мс
            pts.append((cx, y, dur))
        if r == 3 and len(pts) >= 4:                        # одна регрессия: взгляд вернулся назад
            pts.insert(3, (pts[1][0] + 18, pts[2][1], 210))
        fixes.append(pts)

    lay, d = c.layer()
    for r, pts in enumerate(fixes):
        # прыжки внутри строки — дуги над строкой
        for (xa, ya, _), (xb, yb, _) in zip(pts, pts[1:]):
            h = 9 + abs(xb - xa) * 0.05
            seg = []
            for s in range(41):
                t = s / 40
                mx, my = (xa + xb) / 2, ya - h
                x = (1 - t) ** 2 * xa + 2 * (1 - t) * t * mx + t * t * xb
                yy = (1 - t) ** 2 * (ya - 5) + 2 * (1 - t) * t * (my - 6) + t * t * (yb - 5)
                seg.append((c.p(x), c.p(yy)))
            d.line(seg, fill=rgba(PAPER, 0.32), width=int(c.p(1.2)))
        # возвратный скачок к следующей строке — пунктир
        if r + 1 < len(fixes):
            xa, ya, _ = pts[-1]
            xb, yb, _ = fixes[r + 1][0]
            L = math.hypot(xb - xa, yb - ya)
            steps = int(L / 7)
            for s in range(0, steps, 2):
                t0, t1 = s / steps, min(1, (s + 1) / steps)
                c.line(d, xa + (xb - xa) * t0, ya - 5 + (yb - ya) * t0, xa + (xb - xa) * t1, ya - 5 + (yb - ya) * t1, rgba(PAPER, 0.16), 1.2)
    c.put(lay)

    lay, d = c.layer()
    for r, pts in enumerate(fixes):
        for i, (x, y, dur) in enumerate(pts):
            rad = 2.2 + (dur - 150) / 100 * 1.6
            d.ellipse([c.p(x - rad), c.p(y - 5 - rad), c.p(x + rad), c.p(y - 5 + rad)], fill=rgba(PAPER, 0.62))
            if r == 0:
                c.text(d, x, y - 17, str(i + 1), MONO, 8.5, rgba(PAPER, 0.42), anchor='ms')
    c.put(lay)

    # --- fig. 2: одна точка ---------------------------------------------------------------
    X, CY = 868, 330
    main = 'быстрее,'
    size = 88
    xh = c.x_height(BOLD, size)
    base = CY + xh / 2
    gap = 68
    above = ['строкам —', 'поэтому', 'книга', 'читается']
    below = ['легче', 'и', 'дольше.', 'Попробуйте']
    pitch = 34
    ghost_alpha = [0.46, 0.31, 0.20, 0.12]

    lay, d = c.layer()
    # ось фиксации: тонкая коралловая нить, прерванная вокруг главного слова
    # нить проходит между строками и не задевает ни одной буквы
    gxh0 = c.x_height(BOLD, 22)
    rows_y = [CY - gap - 22 - i * pitch for i in range(4)] + [CY + gap + 26 + i * pitch for i in range(4)]
    clear = sorted([(y - gxh0 / 2 - 10, y + gxh0 / 2 + 11) for y in rows_y] + [(CY - gap - 14, CY + gap + 14)])
    y = CY - gap - 22 - 3 * pitch - gxh0 / 2 - 24
    for a, b in clear + [(CY + gap + 26 + 3 * pitch + gxh0 / 2 + 24, 10 ** 6)]:
        if a > y:
            c.line(d, X, y, X, a, rgba(CORAL, 0.22), 1.2)
        y = max(y, b)
    # якорные линии с засечками, как в читалке
    half = 262
    for yy, sgn in ((CY - gap, 1), (CY + gap, -1)):
        c.line(d, X - half, yy, X + half, yy, rgba(PAPER, 0.17), 1.2)
        c.line(d, X, yy, X, yy + sgn * 11, rgba(CORAL, 0.95), 2)
    c.put(lay)

    lay, d = c.layer()
    gsize = 22
    gxh = c.x_height(BOLD, gsize)
    for i, w in enumerate(reversed(above)):
        y = CY - gap - 22 - i * pitch
        c.rsvp_word(d, X, y + gxh / 2, w, BOLD, gsize, ghost_alpha[i], ghost_alpha[i] * 1.35)
    for i, w in enumerate(below):
        y = CY + gap + 26 + i * pitch
        c.rsvp_word(d, X, y + gxh / 2, w, BOLD, gsize, ghost_alpha[i], ghost_alpha[i] * 1.35)
    c.rsvp_word(d, X, base, main, BOLD, size)
    c.put(lay)

    # шкала времени справа: каждое слово — в свой момент, в одном и том же месте
    lay, d = c.layer()
    tx = W - M
    for i in range(4):
        y = CY - gap - 22 - i * pitch
        c.text(d, tx, y + 3, '−%d мс' % ((i + 1) * 200), MONO, 8.5, rgba(PAPER, 0.30), anchor='rs')
        y = CY + gap + 26 + i * pitch
        c.text(d, tx, y + 3, '+%d мс' % ((i + 1) * 200), MONO, 8.5, rgba(PAPER, 0.30), anchor='rs')
    c.text(d, tx, CY + 3, '0 мс', MONO, 8.5, rgba(CORAL, 0.85), anchor='rs')
    c.put(lay)

    # --- подписи фигур ---------------------------------------------------------------------
    lay, d = c.layer()
    cap_y = H - 46
    c.text(d, M, cap_y, 'FIG. 1   ОБЫЧНОЕ ЧТЕНИЕ — 4–5 СКАЧКОВ НА СТРОКУ', MONO, 8.5, rgba(PAPER, 0.40), tracking=1.2)
    c.text(d, tx, cap_y, 'FIG. 2   RSVP — ОДНА ТОЧКА, 300–1000 СЛОВ В МИНУТУ', MONO, 8.5, rgba(PAPER, 0.40), anchor='rs', tracking=1.2)
    c.put(lay)

    out = c.done((W * 2, H * 2))
    card(out, 36).save(path_out, optimize=True)
    out.resize((W, H), Image.LANCZOS).save(social_out, optimize=True)   # превью ссылок — без скруглений


# ---------------------------------------------------------------------------------------
# Анимация: читалка в работе — ритм, опорная буква, знаки только вместе со словом
# ---------------------------------------------------------------------------------------

# Показы — ровно как их собирает phraseAt() в приложении (тесты в band/test/phone-rsvp.test.mjs)
DEMO = ['— Привет, —', 'сказал', 'он.', '— Глазам', 'больше', 'не', 'нужно', 'бегать', 'по',
        'строкам —', 'и', 'именно', 'поэтому', 'получается', 'быстрее.']


def word_ms(word, wpm=300):
    """Длительность показа — как wordDuration() в src/utils/rsvp.js."""
    base = 60000 / max(60, wpm)
    f = 1.0
    n = len(word)
    f += 0.2 if n > 8 else 0
    f += 0.25 if n > 12 else 0
    last = re.sub(r'[»"”’)\]]+$', '', word)[-1:]
    if last in ',;:—–':
        f += 0.35
    if last in '.!?…':
        f += 0.7
    return int(round(base * f))


def demo_gif(path_out):
    W, H, K = 1200, 360, 2
    CX, CY, GAP = 500, 168, 70
    size = 92
    frames, durs = [], []
    total = len(DEMO)

    def frame(word, idx):
        c = Canvas(W, H, K)
        lay, d = c.layer()
        for yy, sgn in ((CY - GAP, 1), (CY + GAP, -1)):
            c.line(d, 64, yy, W - 64, yy, rgba(PAPER, 0.18), 1.5)
            c.line(d, CX, yy, CX, yy + sgn * 13, rgba(CORAL, 0.95), 2.5)
        # низ: темп и ход чтения, как в читалке
        c.text(d, 64, H - 40, '300 СЛОВ/МИН', MONO, 12, rgba(PAPER, 0.45), tracking=1.5)
        c.text(d, W - 64, H - 40, '%02d / %02d' % (idx, total), MONO, 12, rgba(PAPER, 0.45), anchor='rs', tracking=1.5)
        c.line(d, 64, H - 68, W - 64, H - 68, rgba(PAPER, 0.10), 2)
        if idx:
            c.line(d, 64, H - 68, 64 + (W - 128) * idx / total, H - 68, rgba(CORAL, 0.9), 2)
        if word:
            xh = c.x_height(BOLD, size)
            c.rsvp_word(d, CX, CY + xh / 2, word, BOLD, size)
        c.put(lay)
        return c.done((W, H))

    frames.append(frame('', 0)); durs.append(700)
    for i, w in enumerate(DEMO):
        frames.append(frame(w, i + 1)); durs.append(word_ms(w))
    durs[-1] = 1600

    # палитра только из фирменных цветов и плавных переходов между ними — серый не «розовеет»
    def ramp(a, b, n):
        return [tuple(int(round(a[j] + (b[j] - a[j]) * t / (n - 1))) for j in range(3)) for t in range(n)]
    colors = ramp(INK, PAPER, 96) + ramp(INK, CORAL, 96) + ramp(PAPER, CORAL, 48)[1:-1]
    flat = [v for col in colors for v in col]
    flat += [255, 0, 255] * (256 - len(colors))   # хвост палитры — цвет, которого нет в кадре; 255 — прозрачный
    pal = Image.new('P', (1, 1))
    pal.putpalette(flat)
    q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in frames]
    TR = 255
    corner = card(Image.new('RGB', (W, H)), 18).getchannel('A').point(lambda v: 255 if v >= 128 else 0)
    hole = Image.new('P', (W, H), TR)
    for i, f in enumerate(q):
        f.paste(hole, (0, 0), corner.point(lambda v: 255 - v))
    q[0].save(path_out, save_all=True, append_images=q[1:], duration=durs, loop=0, optimize=False,
              disposal=1, transparency=TR)


# ---------------------------------------------------------------------------------------
# Витрина: три экрана телефона и браслет
# ---------------------------------------------------------------------------------------

def rounded_mask(size, radius):
    m = Image.new('L', size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], radius=radius, fill=255)
    return m


def phone(c, cx, top, shot_path, scale, caption):
    """Телефон: тонкая рамка, скруглённый экран, подпись моноширинным шрифтом снизу."""
    shot = Image.open(shot_path).convert('RGB')
    sw, sh = 390 * scale, 844 * scale
    bez = 7 * scale / 0.62
    rad = 44 * scale / 0.62
    x0, y0 = cx - sw / 2, top
    lay, d = c.layer()
    d.rounded_rectangle([c.p(x0 - bez), c.p(y0 - bez), c.p(x0 + sw + bez), c.p(y0 + sh + bez)],
                        radius=c.p(rad + bez), fill=(26, 26, 26, 255), outline=rgba(PAPER, 0.16), width=max(1, int(c.p(1))))
    c.put(lay)
    img = shot.resize((int(c.p(sw)), int(c.p(sh))), Image.LANCZOS)
    c.img.paste(img, (int(c.p(x0)), int(c.p(y0))), rounded_mask(img.size, int(c.p(rad))))
    lay, d = c.layer()
    c.text(d, cx, y0 + sh + bez + 30, caption, MONO, 9.5, rgba(PAPER, 0.45), anchor='ms', tracking=1.8)
    c.put(lay)


def showcase(shots_dir, path_out):
    W, H, K = 1200, 688, 2
    c = Canvas(W, H, K)
    side, mid = 0.6, 0.68
    top_mid = 40
    top_side = top_mid + (844 * (mid - side)) / 2
    phone(c, 230, top_side, os.path.join(shots_dir, 'library.png'), side, 'БИБЛИОТЕКА')
    phone(c, 970, top_side, os.path.join(shots_dir, 'settings.png'), side, 'СТАТИСТИКА И НАСТРОЙКИ')
    phone(c, 600, top_mid, os.path.join(shots_dir, 'reader.png'), mid, 'ЧИТАЛКА · ТЕКСТ ВОКРУГ СЛОВА')
    card(c.done((W * 2, H * 2)), 36).save(path_out, optimize=True)


def band(path_out, word='строкам —'):
    """Xiaomi Smart Band 10 лёжа: слово идёт вдоль длинной стороны экрана, как на запястье."""
    W, H, K = 1200, 400, 3
    c = Canvas(W, H, K)
    CX, CY = 600, 188
    BW, BH = 560, 236          # корпус
    SW, SH = 520, 200          # экран (у Band 10 это капсула)
    lay, d = c.layer()
    # ремешок — одна цельная лента позади корпуса; дырочки только на одном конце
    SL, SR, SHH = 70, W - 70, 66
    d.rounded_rectangle([c.p(SL), c.p(CY - SHH), c.p(SR), c.p(CY + SHH)], radius=c.p(SHH),
                        fill=(21, 21, 21, 255), outline=rgba(PAPER, 0.08), width=max(1, int(c.p(1))))
    for k in range(7):
        hx = SR - 70 - k * 28
        d.ellipse([c.p(hx - 3.2), c.p(CY - 3.2), c.p(hx + 3.2), c.p(CY + 3.2)], fill=(8, 8, 8, 255),
                  outline=rgba(PAPER, 0.07), width=max(1, int(c.p(0.8))))
    c.put(lay)
    lay, d = c.layer()
    d.rounded_rectangle([c.p(CX - BW / 2), c.p(CY - BH / 2), c.p(CX + BW / 2), c.p(CY + BH / 2)], radius=c.p(BH / 2),
                        fill=(34, 34, 34, 255), outline=rgba(PAPER, 0.20), width=max(1, int(c.p(1.2))))
    d.rounded_rectangle([c.p(CX - SW / 2), c.p(CY - SH / 2), c.p(CX + SW / 2), c.p(CY + SH / 2)], radius=c.p(SH / 2),
                        fill=(0, 0, 0, 255))
    c.put(lay)
    lay, d = c.layer()
    size = 64
    xh = c.x_height(BOLD, size)
    # слово по центру экрана: ось опорной буквы вычисляем от общей ширины
    f = focus_index(word)
    wb, wm, wa = (c.width(BOLD, size, s) for s in (word[:f], word[f], word[f + 1:]))
    fx = CX - (wb + wm + wa) / 2 + wb + wm / 2
    c.rsvp_word(d, fx, CY + xh / 2, word, BOLD, size)
    c.text(d, CX, H - 34, 'XIAOMI SMART BAND 10  ·  СЛОВО ВДОЛЬ ЭКРАНА  ·  СИНХРОНИЗАЦИЯ С ТЕЛЕФОНОМ',
           MONO, 9, rgba(PAPER, 0.42), anchor='ms', tracking=1.6)
    c.put(lay)
    card(c.done((W * 2, H * 2)), 36).save(path_out, optimize=True)


if __name__ == '__main__':
    what = sys.argv[1:] or ['hero', 'gif', 'showcase', 'band']
    if 'showcase' in what:
        showcase(os.environ.get('SHOTS', os.path.join(HERE, '..', 'screens')), os.path.join(HERE, 'showcase.png'))
        print('showcase.png')
    if 'band' in what:
        band(os.path.join(HERE, 'band.png'))
        print('band.png')
    if 'hero' in what:
        hero(os.path.join(HERE, 'hero.png'), os.path.join(HERE, 'social-preview.png'))
        print('hero.png, social-preview.png')
    if 'gif' in what:
        demo_gif(os.path.join(HERE, 'reading.gif'))
        print('reading.gif')
