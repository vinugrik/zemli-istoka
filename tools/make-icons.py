"""Генерация иконок PWA для «Земель истока»."""
from PIL import Image, ImageDraw

BG = (20, 24, 15, 255)
GOLD = (210, 171, 85, 255)
GOLD_SOFT = (210, 171, 85, 120)
GREEN = (127, 161, 104, 255)


def draw_icon(size: int, padding_ratio: float) -> Image.Image:
    img = Image.new("RGBA", (size, size), BG)
    draw = ImageDraw.Draw(img)
    pad = size * padding_ratio
    box = (pad, pad, size - pad, size - pad)
    width = max(2, int(size * 0.022))

    # внешнее кольцо — «граница земель»
    draw.ellipse(box, outline=GOLD, width=width)

    # внутреннее кольцо — кольца старого дерева
    inner_pad = size * (padding_ratio + 0.11)
    inner = (inner_pad, inner_pad, size - inner_pad, size - inner_pad)
    draw.ellipse(inner, outline=GOLD_SOFT, width=max(2, int(size * 0.014)))

    # ось-стрелка компаса
    cx, cy = size / 2, size / 2
    r = size * (0.5 - padding_ratio - 0.06)
    draw.polygon(
        [(cx, cy - r), (cx + r * 0.22, cy), (cx, cy + r * 0.15), (cx - r * 0.22, cy)],
        fill=GOLD,
    )
    draw.polygon(
        [(cx, cy + r * 0.15), (cx + r * 0.22, cy), (cx, cy + r * 0.95), (cx - r * 0.22, cy)],
        fill=GREEN,
    )
    draw.ellipse((cx - size * 0.035, cy - size * 0.035, cx + size * 0.035, cy + size * 0.035), fill=BG)
    return img


def main() -> None:
    out = "app/public/icons"
    for name, size in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)]:
        draw_icon(size, 0.1).convert("RGB").save(f"{out}/{name}", optimize=True)
    # maskable: безопасная зона — больше отступ
    draw_icon(512, 0.18).convert("RGB").save(f"{out}/icon-maskable-512.png", optimize=True)
    print("icons written")


if __name__ == "__main__":
    main()
