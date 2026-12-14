"""Build the web assets for NEAR from the originals in assets-src/.

Run from the repo root:  python3 -I tools/build_assets.py [--only static|hands|sfx]

assets-src/ (originals, not committed)       ->  assets/ (committed, small)
  cards.png      12 playing cards 0-11        ->  assets/card/0..11.webp
  chips.png      6 chips 0-5                  ->  assets/chip/0..5.webp
  led_0_11.png   LED numbers 0-11             ->  assets/led/0..11.webp   (white, tinted in CSS)
  led_12_23.png  LED numbers 12-23            ->  assets/led/12..23.webp
  device.png     rugged display frame         ->  assets/device.webp
  table_*.png    marble table                 ->  assets/table.webp
  hands/sN_fK.png  hand set N, frame K        ->  assets/hand/sN_fK.webp (cut out) + frames.js
  sfx/*.mp3                                   ->  audio/sfx-*.mp3 (mono, 22 kHz, 32 kbps)
"""
import json
import os
import subprocess
import sys

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets-src')
OUT = os.path.join(ROOT, 'assets')

STAGE_W, STAGE_H = 1600, 900          # every hand frame / table is delivered at this size
WEBP_Q = 72
# the generator's sparkle watermark sits here on every 16:9 source (fractions of w/h)
MARK_BOX = (0.875, 0.80, 0.94, 0.91)


def read(path, alpha=False):
    flag = cv2.IMREAD_UNCHANGED if alpha else cv2.IMREAD_COLOR
    data = np.fromfile(path, dtype=np.uint8)          # handles non-ASCII paths
    im = cv2.imdecode(data, flag)
    if im is None:
        raise FileNotFoundError(path)
    return im


def write_webp(path, im, q=WEBP_Q):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    ok, buf = cv2.imencode('.webp', im, [cv2.IMWRITE_WEBP_QUALITY, q])
    if not ok:
        raise RuntimeError('webp encode failed: ' + path)
    buf.tofile(path)
    return os.path.getsize(path)


def mark_rect(im):
    h, w = im.shape[:2]
    x0, y0, x1, y1 = MARK_BOX
    return int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)


def kill_mark(im):
    """Black out the watermark corner (used on assets that sit on black)."""
    x0, y0, x1, y1 = mark_rect(im)
    out = im.copy()
    out[y0:y1, x0:x1] = 0
    return out


def inpaint_mark(im):
    x0, y0, x1, y1 = mark_rect(im)
    mask = np.zeros(im.shape[:2], np.uint8)
    mask[y0:y1, x0:x1] = 255
    return cv2.inpaint(im, mask, 9, cv2.INPAINT_TELEA)


def components(mask, min_area):
    n, _, stats, cent = cv2.connectedComponentsWithStats(mask, 8)
    return [(stats[i], cent[i]) for i in range(1, n) if stats[i][cv2.CC_STAT_AREA] >= min_area]


def only_component(mask, stat):
    x, y, w, h = stat[:4]
    sub = np.zeros_like(mask)
    sub[y:y + h, x:x + w] = mask[y:y + h, x:x + w]
    cnts = cv2.findContours(sub, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0]
    return max(cnts, key=cv2.contourArea)


def order_quad(pts):
    pts = np.array(pts, np.float32).reshape(4, 2)
    s, d = pts.sum(1), np.diff(pts, axis=1).ravel()
    return np.array([pts[np.argmin(s)], pts[np.argmin(d)], pts[np.argmax(s)], pts[np.argmax(d)]], np.float32)


def rounded_alpha(w, h, r):
    a = np.zeros((h, w), np.uint8)
    cv2.rectangle(a, (r, 0), (w - 1 - r, h - 1), 255, -1)
    cv2.rectangle(a, (0, r), (w - 1, h - 1 - r), 255, -1)
    for cx, cy in ((r, r), (w - 1 - r, r), (r, h - 1 - r), (w - 1 - r, h - 1 - r)):
        cv2.circle(a, (cx, cy), r, 255, -1, cv2.LINE_AA)
    return cv2.GaussianBlur(a, (3, 3), 0)


# --------------------------------------------------------------------------- cards
CARD_W, CARD_H = 250, 350


def build_cards():
    im = read(os.path.join(SRC, 'cards.png'))    # this sheet carries no watermark
    gray = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    mask = cv2.threshold(gray, 120, 255, cv2.THRESH_BINARY)[1]
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    items = components(mask, 50000)
    if len(items) != 12:
        raise RuntimeError(f'expected 12 cards, found {len(items)}')
    mid = np.median([c[1] for _, c in items])
    items.sort(key=lambda it: (it[1][1] > mid, it[1][0]))   # top row first, then left to right
    dst = np.array([[0, 0], [CARD_W - 1, 0], [CARD_W - 1, CARD_H - 1], [0, CARD_H - 1]], np.float32)
    for n, (st, _) in enumerate(items):
        quad = order_quad(cv2.boxPoints(cv2.minAreaRect(only_component(mask, st))))
        warp = cv2.warpPerspective(im, cv2.getPerspectiveTransform(quad, dst), (CARD_W, CARD_H), flags=cv2.INTER_AREA)
        rgba = cv2.cvtColor(warp, cv2.COLOR_BGR2BGRA)
        rgba[:, :, 3] = rounded_alpha(CARD_W, CARD_H, 14)
        write_webp(os.path.join(OUT, 'card', f'{n}.webp'), rgba, 80)
    print('cards: 12')


# --------------------------------------------------------------------------- chips
CHIP_S = 220


def build_chips():
    im = kill_mark(read(os.path.join(SRC, 'chips.png')))
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    bright = hsv[:, :, 2] > 70
    colored = (hsv[:, :, 1] > 90) & (hsv[:, :, 2] > 40)
    mask = (bright | colored).astype(np.uint8) * 255
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
    items = components(mask, 40000)
    if len(items) != 6:
        raise RuntimeError(f'expected 6 chips, found {len(items)}')
    items.sort(key=lambda it: it[1][0])
    for n, (st, _) in enumerate(items):
        (cx, cy), r = cv2.minEnclosingCircle(only_component(mask, st))
        r *= 0.985
        x0, y0, d = int(cx - r), int(cy - r), int(2 * r)
        crop = cv2.resize(im[y0:y0 + d, x0:x0 + d], (CHIP_S, CHIP_S), interpolation=cv2.INTER_AREA)
        a = np.zeros((CHIP_S, CHIP_S), np.uint8)
        cv2.circle(a, (CHIP_S // 2, CHIP_S // 2), CHIP_S // 2 - 2, 255, -1, cv2.LINE_AA)
        rgba = cv2.cvtColor(crop, cv2.COLOR_BGR2BGRA)
        rgba[:, :, 3] = a
        write_webp(os.path.join(OUT, 'chip', f'{n}.webp'), rgba, 80)
    print('chips: 6')


# --------------------------------------------------------------------------- LED numbers
def runs(profile, thresh, min_gap):
    """Spans where profile > thresh, merging gaps shorter than min_gap."""
    out, start, gap = [], None, 0
    for i, v in enumerate(profile > thresh):
        if v:
            start = i if start is None else start
            gap = 0
        elif start is not None:
            gap += 1
            if gap >= min_gap:
                out.append((start, i - gap + 1))
                start, gap = None, 0
    if start is not None:
        out.append((start, len(profile)))
    return out


def led_cells(path, rows, modules, thresh, group):
    """Find digit modules by their faint unlit segments (a lone '1' only lights its right side),
    then join every `group` neighbouring modules into one number cell."""
    gray = cv2.cvtColor(kill_mark(read(path)), cv2.COLOR_BGR2GRAY)
    seg = (gray > thresh).astype(np.float32)
    row_spans = [r for r in runs(seg.sum(1), 20, 30) if r[1] - r[0] > 60]
    if len(row_spans) != rows:
        raise RuntimeError(f'{path}: expected {rows} rows, found {row_spans}')
    cells = []
    for y0, y1 in row_spans:
        cols = [c for c in runs(seg[y0:y1].sum(0), 3, 25) if c[1] - c[0] > 15]
        if len(cols) != modules:
            raise RuntimeError(f'{path}: expected {modules} modules in row, found {len(cols)}: {cols}')
        cells += [(cols[i][0], y0, cols[i + group - 1][1], y1) for i in range(0, modules, group)]
    return gray, cells


LED_H = 120
# score red, round green, target blue, common sum white (RGB)
LED_COLORS = {'red': (255, 69, 58), 'green': (48, 219, 91), 'blue': (64, 156, 255), 'white': (245, 245, 247)}


def tint_led(gray, rgb):
    """White-on-black LED -> coloured glyph on transparency, with a hot white core."""
    lum = gray.astype(np.float32) / 255
    core = np.clip(lum ** 3 * 0.55, 0, 1)[..., None]
    col = np.array(rgb[::-1], np.float32)[None, None, :]                # BGR
    bgr = np.clip(col * (1 - core) + 255 * core, 0, 255)
    alpha = np.clip(lum * 1.15, 0, 1) * 255
    return np.dstack([bgr, alpha]).astype(np.uint8)


def build_leds():
    # (file, rows, modules per row, segment threshold, modules per number, first number)
    jobs = [('led_0_11.png', 1, 12, 25, 1, 0), ('led_12_23.png', 2, 12, 45, 2, 12)]
    for name, rows, modules, thresh, group, first in jobs:
        gray, cells = led_cells(os.path.join(SRC, name), rows, modules, thresh, group)
        ref = max(y1 - y0 for _, y0, _, y1 in cells)
        pad = int(ref * 0.12)
        for k, (x0, y0, x1, y1) in enumerate(cells):
            cy = (y0 + y1) // 2
            crop = gray[max(0, cy - ref // 2 - pad):cy + ref // 2 + pad, max(0, x0 - pad):x1 + pad]
            w = max(1, round(crop.shape[1] * LED_H / crop.shape[0]))
            crop = cv2.resize(crop, (w, LED_H), interpolation=cv2.INTER_AREA)
            # unlit segments stay as a faint ghost; the studio black becomes transparent
            crop = np.clip((crop.astype(np.float32) - 14) * 1.08, 0, 255).astype(np.uint8)
            for cname, rgb in LED_COLORS.items():
                write_webp(os.path.join(OUT, 'led', cname, f'{first + k}.webp'), tint_led(crop, rgb), 82)
    print('led: 24 x', len(LED_COLORS), 'colours')


# --------------------------------------------------------------------------- device frame
DEVICE_W = 1100


def build_device():
    im = kill_mark(read(os.path.join(SRC, 'device.png')))
    h, w = im.shape[:2]
    gray = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    solid = cv2.morphologyEx((gray > 16).astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    cv2.floodFill(solid, np.zeros((h + 2, w + 2), np.uint8), (0, 0), 128)   # outside -> 128
    alpha = cv2.GaussianBlur(np.where(solid == 128, 0, 255).astype(np.uint8), (5, 5), 0)
    ys, xs = np.where(alpha > 0)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    rgba = cv2.cvtColor(im, cv2.COLOR_BGR2BGRA)
    rgba[:, :, 3] = alpha
    rgba = rgba[y0:y1, x0:x1]
    scale = DEVICE_W / rgba.shape[1]
    rgba = cv2.resize(rgba, (DEVICE_W, round(rgba.shape[0] * scale)), interpolation=cv2.INTER_AREA)
    write_webp(os.path.join(OUT, 'device.webp'), rgba, 78)
    print('device', rgba.shape[1], 'x', rgba.shape[0], 'from crop', (x0, y0, x1, y1), 'scale', round(scale, 4))


def build_table():
    im = inpaint_mark(read(os.path.join(SRC, 'table_black.png')))
    im = cv2.resize(im, (STAGE_W, STAGE_H), interpolation=cv2.INTER_AREA)
    write_webp(os.path.join(OUT, 'table.webp'), im, 70)
    print('table')


# --------------------------------------------------------------------------- hands
GRABCUT_SCALE = 0.4


def keep_largest_filled(fg):
    h, w = fg.shape
    n, lab, stats, _ = cv2.connectedComponentsWithStats(fg, 8)
    if n > 1:
        fg = np.where(lab == 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA])), 255, 0).astype(np.uint8)
    outside = cv2.bitwise_not(fg)
    cv2.floodFill(outside, np.zeros((h + 2, w + 2), np.uint8), (0, 0), 0)   # what's left = holes
    return cv2.bitwise_or(fg, outside)


def hand_alpha(im):
    """Cut the hand off its dark studio background with GrabCut seeded by brightness."""
    h, w = im.shape[:2]
    L = cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2LAB)[:, :, 0], (0, 0), 3)
    border = np.concatenate([L[:20].ravel(), L[:, :20].ravel(), L[:, -20:].ravel()])
    bg = float(np.percentile(border, 90))
    seed = np.full((h, w), cv2.GC_PR_BGD, np.uint8)
    seed[L > bg + 40] = cv2.GC_PR_FGD
    seed[L > bg + 75] = cv2.GC_FGD
    seed[L < bg + 6] = cv2.GC_BGD
    x0, y0, x1, y1 = mark_rect(im)
    seed[y0:y1, x0:x1] = cv2.GC_BGD
    sm = cv2.resize(im, None, fx=GRABCUT_SCALE, fy=GRABCUT_SCALE, interpolation=cv2.INTER_AREA)
    sseed = cv2.resize(seed, (sm.shape[1], sm.shape[0]), interpolation=cv2.INTER_NEAREST)
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(sm, sseed, None, bgd, fgd, 5, cv2.GC_INIT_WITH_MASK)
    fg = np.where((sseed == cv2.GC_FGD) | (sseed == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    fg = (cv2.resize(fg, (w, h), interpolation=cv2.INTER_LINEAR) > 127).astype(np.uint8) * 255
    fg = cv2.morphologyEx(keep_largest_filled(fg), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    return cv2.GaussianBlur(fg, (0, 0), 1.6)


def build_hands():
    hd = os.path.join(SRC, 'hands')
    manifest = {}
    for f in sorted(x for x in os.listdir(hd) if x.endswith('.png')):
        key = f[:-4]                       # sN_fK
        s, k = key.split('_')
        im = cv2.resize(read(os.path.join(hd, f)), (STAGE_W, STAGE_H), interpolation=cv2.INTER_AREA)
        rgba = cv2.cvtColor(im, cv2.COLOR_BGR2BGRA)
        rgba[:, :, 3] = hand_alpha(im)
        size = write_webp(os.path.join(OUT, 'hand', key + '.webp'), rgba, 70)
        manifest.setdefault(s, []).append(int(k[1:]))
        print(key, size // 1024, 'KB')
    manifest = {s: sorted(v) for s, v in manifest.items()}
    # a script (not JSON) so the list also loads when index.html is opened straight from disk
    with open(os.path.join(OUT, 'hand', 'frames.js'), 'w') as fp:
        fp.write('// generated by tools/build_assets.py: hand set -> frame numbers\n')
        fp.write('window.NEAR_HAND_FRAMES = ' + json.dumps(manifest) + ';\n')
    print('hand frames', manifest)


# --------------------------------------------------------------------------- sfx
SFX = {  # name: (source, duration or None, fade-out seconds)
    'take': ('take.mp3', None, 0),
    'take2': ('take2.mp3', None, 0),
    'shuffle': ('shuffle.mp3', 1.6, 0.25),
    'boom': ('boom.mp3', 3.2, 1.2),
    'count': ('count.mp3', None, 0),
}


def build_sfx():
    for name, (src, dur, fade) in SFX.items():
        out = os.path.join(ROOT, 'audio', f'sfx-{name}.mp3')
        args = ['ffmpeg', '-v', 'error', '-y', '-i', os.path.join(SRC, 'sfx', src)]
        if dur:
            args += ['-t', str(dur)]
        if dur and fade:
            args += ['-af', f'afade=t=out:st={dur - fade}:d={fade}']
        args += ['-ac', '1', '-ar', '22050', '-b:a', '32k', out]
        subprocess.run(args, check=True)
        print('sfx', name, os.path.getsize(out) // 1024, 'KB')


if __name__ == '__main__':
    only = sys.argv[sys.argv.index('--only') + 1] if '--only' in sys.argv else None
    if only in (None, 'static'):
        build_cards(); build_chips(); build_leds(); build_device(); build_table()
    if only in (None, 'hands'):
        build_hands()
    if only in (None, 'sfx'):
        build_sfx()
