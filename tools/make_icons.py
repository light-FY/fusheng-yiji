# -*- coding: utf-8 -*-
"""生成「浮生一记」启动图标：宣纸底 + 朱砂印章。
绘制时 4 倍超采样再降采样，避免锯齿与半透明边缘发黑。"""

import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

S = 1024
PAPER = (245, 241, 231)
PAPER_HI = (252, 249, 242)
PAPER_WARM = (228, 216, 194)
ZHU = (166, 64, 47)
FONT = r"C:\Windows\Fonts\simkai.ttf"
OUT = os.path.join(os.path.dirname(__file__), "..", "app", "src", "main", "res")
PREVIEW = os.path.join(os.path.dirname(__file__), "..", "preview")


def paper():
    img = Image.new("RGB", (S, S), PAPER)
    glow = Image.radial_gradient("L").resize((S, S), Image.LANCZOS)
    white = Image.new("RGB", (S, S), PAPER_HI)
    img = Image.composite(white, img, glow.point(lambda v: int(v * 0.55)))
    warm = Image.radial_gradient("L").resize((S, S), Image.LANCZOS).transpose(Image.ROTATE_180)
    warmc = Image.new("RGB", (S, S), PAPER_WARM)
    img = Image.composite(warmc, img, warm.point(lambda v: int(v * 0.34)))
    return img


def seal():
    """返回 box×box 的印章 RGBA 图，边缘抗锯齿。"""
    pad = 152
    box = S - pad * 2
    SS = 4
    B = box * SS

    big = Image.new("RGBA", (B, B), (0, 0, 0, 0))
    d = ImageDraw.Draw(big)
    radius = int(B * 0.10)
    d.rounded_rectangle([0, 0, B - 1, B - 1], radius=radius, fill=ZHU + (255,))

    # 内白细线（印面留白）
    inset = int(B * 0.055)
    d.rounded_rectangle(
        [inset, inset, B - inset, B - inset],
        radius=int(radius * 0.82),
        outline=(255, 252, 245, 78),
        width=max(3, int(B * 0.006)),
    )

    # 字
    f = ImageFont.truetype(FONT, int(B * 0.615))
    text = "记"
    tb = d.textbbox((0, 0), text, font=f)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    tx = (B - tw) / 2 - tb[0]
    ty = (B - th) / 2 - tb[1] - B * 0.010
    d.text((tx, ty), text, font=f, fill=(253, 249, 242, 255))

    # 轻微旋转：先在 4 倍图上转，再降采样
    big = big.rotate(-3.2, resample=Image.BICUBIC, expand=False)
    small = big.resize((box, box), Image.LANCZOS)

    # 做旧噪点（只作用在实心区域内）
    alpha = small.split()[3]
    noise = Image.effect_noise((box, box), 22).convert("L")
    noise = noise.point(lambda v: int((v - 128) * 0.55 + 128))
    tex = Image.merge("RGBA", (noise, noise, noise, Image.new("L", (box, box), 16)))
    small = Image.alpha_composite(small, tex)
    small.putalpha(alpha)
    return small


def drop_shadow(mask):
    sh = Image.new("RGBA", (S, S), (108, 86, 56, 0))
    sh.putalpha(mask.point(lambda v: int(v * 0.22)))
    return sh.filter(ImageFilter.GaussianBlur(22))


def build():
    pad = 152
    base = paper().convert("RGBA")
    sl = seal()

    # 阴影：印章蒙版平移到整图坐标
    full = Image.new("L", (S, S), 0)
    full.paste(sl.split()[3], (pad, pad))
    base = Image.alpha_composite(base, drop_shadow(full))
    base.alpha_composite(sl, (pad, pad))

    # 圆角（启动器还会再裁一次）
    m = Image.new("L", (S, S), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(base, (0, 0), m)
    return out


def save(img):
    for folder, px in {
        "mipmap-mdpi": 48,
        "mipmap-hdpi": 72,
        "mipmap-xhdpi": 96,
        "mipmap-xxhdpi": 144,
        "mipmap-xxxhdpi": 192,
    }.items():
        d = os.path.join(OUT, folder)
        os.makedirs(d, exist_ok=True)
        img.resize((px, px), Image.LANCZOS).save(os.path.join(d, "ic_launcher.png"))
        print("wrote", folder, px)

    os.makedirs(PREVIEW, exist_ok=True)
    img.save(os.path.join(PREVIEW, "icon-1024.png"))
    img.resize((512, 512), Image.LANCZOS).save(os.path.join(PREVIEW, "icon-512.png"))
    img.resize((48, 48), Image.LANCZOS).resize((256, 256), Image.NEAREST).save(
        os.path.join(PREVIEW, "icon-48-zoom.png"))
    print("preview saved")


if __name__ == "__main__":
    save(build())
