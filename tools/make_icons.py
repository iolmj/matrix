# -*- coding: utf-8 -*-
"""生成 PWA 图标：浅灰底 + 方括号 + 2×2 矩阵数字，与 App 视觉一致。"""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "icons")
os.makedirs(OUT, exist_ok=True)

BG = (233, 233, 234)
INK = (53, 53, 58)
S = 1024


def load_font(size):
    for name in ("segoeuil.ttf", "segoeui.ttf", "arial.ttf"):
        p = os.path.join(r"C:\Windows\Fonts", name)
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def draw_icon(pad_ratio=0.0):
    """pad_ratio 越大，内容越往里缩（给 maskable 用）。"""
    img = Image.new("RGB", (S, S), BG)
    d = ImageDraw.Draw(img)

    inner = int(S * (1 - pad_ratio * 2))
    off = (S - inner) // 2
    lw = max(10, int(inner * 0.028))          # 线宽
    arm = int(inner * 0.085)                  # 括号横臂长
    top = off + int(inner * 0.16)
    bot = off + int(inner * 0.84)
    lx = off + int(inner * 0.16)
    rx = off + int(inner * 0.84)

    # 左括号
    d.line([(lx + arm, top), (lx, top), (lx, bot), (lx + arm, bot)], fill=INK, width=lw, joint="curve")
    # 右括号
    d.line([(rx - arm, top), (rx, top), (rx, bot), (rx - arm, bot)], fill=INK, width=lw, joint="curve")

    font = load_font(int(inner * 0.185))
    cx1 = off + int(inner * 0.335)
    cx2 = off + int(inner * 0.615)
    cy1 = off + int(inner * 0.34)
    cy2 = off + int(inner * 0.62)
    for text, cx, cy in (("1", cx1, cy1), ("2", cx2, cy1), ("3", cx1, cy2), ("4", cx2, cy2)):
        d.text((cx, cy), text, font=font, fill=INK, anchor="mm")

    return img


def save(img, name, size):
    img.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, name), "PNG", optimize=True)
    print("saved", name, size)


base = draw_icon(0.0)
save(base, "icon-180.png", 180)
save(base, "icon-192.png", 192)
save(base, "icon-512.png", 512)
save(base, "icon-1024.png", 1024)

# maskable：内容缩到安全区（约 80%）
mask = draw_icon(0.10)
save(mask, "icon-maskable-512.png", 512)

# 备用：开发用的 favicon
save(base, "favicon.png", 64)
