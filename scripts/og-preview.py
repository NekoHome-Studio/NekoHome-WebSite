#!/usr/bin/env python3
"""
解析目标网页的 Open Graph / Twitter Card / Telegram 链接预览元数据，
抓取对应预览图并拼合成一张高分辨率预览诊断图。

用法：
  python scripts/og-preview.py http://localhost:8080
  python scripts/og-preview.py http://localhost:8080 -o og-preview.png
  python scripts/og-preview.py https://nekohome.cc --no-fallback-local
"""

from __future__ import annotations

import argparse
import io
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path
from typing import Optional

from PIL import Image, ImageDraw, ImageFont, ImageOps

USER_AGENT = "TelegramBot (like TwitterBot) NekoHome-OG-Preview/1.0"


class MetaParser(HTMLParser):
    """零依赖 HTML Meta / Title / Canonical 解析器。"""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.in_title = False
        self.title_parts: list[str] = []
        self.meta_name: dict[str, str] = {}
        self.meta_prop: dict[str, str] = {}
        self.canonical: str = ""
        self.icons: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        attr_map = {k.lower(): (v or "").strip() for k, v in attrs}
        if t == "title":
            self.in_title = True
        elif t == "meta":
            content = attr_map.get("content", "")
            if not content:
                return
            prop = attr_map.get("property", "").lower()
            name = attr_map.get("name", "").lower()
            if prop and prop not in self.meta_prop:
                self.meta_prop[prop] = content
            if name and name not in self.meta_name:
                self.meta_name[name] = content
        elif t == "link":
            rel = attr_map.get("rel", "").lower()
            href = attr_map.get("href", "")
            if not href:
                return
            rels = set(rel.split())
            if "canonical" in rels and not self.canonical:
                self.canonical = href
            if "icon" in rels:
                self.icons.append(href)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "title":
            self.in_title = False

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_parts.append(data)

    @property
    def title(self) -> str:
        return "".join(self.title_parts).strip()


@dataclass
class FetchedImage:
    raw_url: str
    resolved_url: str
    image: Optional[Image.Image] = None
    width: int = 0
    height: int = 0
    fmt: str = ""
    size_bytes: int = 0
    source_mode: str = "NONE"  # LIVE | LOCAL_FALLBACK | FAILED | NONE
    error: str = ""

    @property
    def ratio(self) -> float:
        return (self.width / self.height) if self.height else 0.0

    @property
    def ok(self) -> bool:
        return self.image is not None


@dataclass
class PageMeta:
    request_url: str
    final_url: str
    status: int
    title: str
    description: str
    canonical: str
    og: dict[str, str] = field(default_factory=dict)
    twitter: dict[str, str] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)


def normalize_url(url: str) -> str:
    url = url.strip()
    if not url:
        raise ValueError("URL 不能为空")
    if "://" not in url:
        url = "http://" + url
    return url


def http_get(url: str, timeout: float = 8.0) -> tuple[int, str, bytes, str]:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/xhtml+xml,image/*,*/*;q=0.8",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        status = getattr(resp, "status", 200)
        final_url = resp.geturl()
        ctype = resp.headers.get("Content-Type", "")
        body = resp.read()
        return status, final_url, body, ctype


def decode_html(body: bytes, content_type: str) -> str:
    charset = "utf-8"
    for part in content_type.split(";"):
        part = part.strip()
        if part.lower().startswith("charset="):
            charset = part.split("=", 1)[1].strip().strip('"')
            break
    try:
        return body.decode(charset, errors="replace")
    except LookupError:
        return body.decode("utf-8", errors="replace")


def parse_page(url: str, timeout: float = 8.0) -> PageMeta:
    norm = normalize_url(url)
    status, final_url, body, ctype = http_get(norm, timeout=timeout)
    html = decode_html(body, ctype)
    parser = MetaParser()
    parser.feed(html)

    og = {k: v for k, v in parser.meta_prop.items() if k.startswith("og:")}
    tw = {}
    for k, v in parser.meta_name.items():
        if k.startswith("twitter:"):
            tw[k] = v
    for k, v in parser.meta_prop.items():
        if k.startswith("twitter:") and k not in tw:
            tw[k] = v

    warnings: list[str] = []
    for key, val in [("og:image", og.get("og:image", "")), ("twitter:image", tw.get("twitter:image", ""))]:
        if val:
            if "\\" in val:
                warnings.append(f"{key} 包含反斜杠路径，社交爬虫通常无法解析")
            if not val.lower().startswith(("http://", "https://")):
                warnings.append(f"{key} 使用相对路径，建议改为绝对 HTTPS URL")

    if not og.get("og:title"):
        warnings.append("缺少 og:title，平台将回退至 <title>")
    if not og.get("og:description"):
        warnings.append("缺少 og:description，平台将回退至 meta description")
    if not og.get("og:image"):
        warnings.append("缺少 og:image，OG / Telegram 可能无预览图")

    return PageMeta(
        request_url=norm,
        final_url=final_url,
        status=status,
        title=parser.title,
        description=parser.meta_name.get("description", ""),
        canonical=parser.canonical,
        og=og,
        twitter=tw,
        warnings=warnings,
    )


def fetch_preview_image(
    raw_url: str,
    page_url: str,
    fallback_local: bool = True,
    timeout: float = 8.0,
) -> FetchedImage:
    if not raw_url:
        return FetchedImage(raw_url="", resolved_url="", source_mode="NONE")

    cleaned = raw_url.replace("\\", "/")
    resolved = urllib.parse.urljoin(page_url, cleaned)

    def try_load(target: str, mode: str) -> FetchedImage:
        _, _, data, _ = http_get(target, timeout=timeout)
        img = Image.open(io.BytesIO(data))
        fmt = (img.format or "").upper()
        img = ImageOps.exif_transpose(img).convert("RGBA")
        return FetchedImage(
            raw_url=raw_url,
            resolved_url=target,
            image=img,
            width=img.width,
            height=img.height,
            fmt=fmt,
            size_bytes=len(data),
            source_mode=mode,
        )

    first_err = ""
    try:
        return try_load(resolved, "LIVE")
    except Exception as exc:
        first_err = str(exc)

    if fallback_local:
        page_parsed = urllib.parse.urlparse(page_url)
        img_parsed = urllib.parse.urlparse(resolved)
        is_local_page = page_parsed.hostname in {"localhost", "127.0.0.1", "::1"}
        if is_local_page and img_parsed.netloc != page_parsed.netloc and img_parsed.path:
            local_url = urllib.parse.urlunparse(
                (page_parsed.scheme, page_parsed.netloc, img_parsed.path, "", img_parsed.query, "")
            )
            try:
                return try_load(local_url, "LOCAL_FALLBACK")
            except Exception as exc2:
                first_err = f"线上失败({first_err}); 本地回退失败({exc2})"

    return FetchedImage(
        raw_url=raw_url,
        resolved_url=resolved,
        source_mode="FAILED",
        error=first_err,
    )


# ---------- 字体与文本排版工具 ----------

def find_font_path(candidates: list[str]) -> Optional[str]:
    for p in candidates:
        if os.path.isfile(p):
            return p
    return None


FONT_REG_PATH = find_font_path([
    r"C:\Windows\Fonts\msyh.ttc",
    r"C:\Windows\Fonts\simhei.ttf",
    "/System/Library/Fonts/PingFang.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
])

FONT_BOLD_PATH = find_font_path([
    r"C:\Windows\Fonts\msyhbd.ttc",
    r"C:\Windows\Fonts\msyh.ttc",
    r"C:\Windows\Fonts\simhei.ttf",
    "/System/Library/Fonts/PingFang.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
])

FONT_MONO_PATH = find_font_path([
    r"C:\Windows\Fonts\consola.ttf",
    r"C:\Windows\Fonts\msyh.ttc",
    "/System/Library/Fonts/Menlo.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
])


def load_font(size: int, style: str = "regular") -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    path = {"bold": FONT_BOLD_PATH, "mono": FONT_MONO_PATH}.get(style, FONT_REG_PATH)
    if path:
        try:
            return ImageFont.truetype(path, size=size)
        except OSError:
            pass
    return ImageFont.load_default()


def text_width(draw: ImageDraw.ImageDraw, text: str, font) -> float:
    return draw.textlength(text, font=font)


def wrap_text(
    draw: ImageDraw.ImageDraw,
    text: str,
    font,
    max_width: int,
    max_lines: Optional[int] = None,
) -> list[str]:
    if not text:
        return []
    lines: list[str] = []
    for para in text.splitlines():
        cur = ""
        for ch in para:
            cand = cur + ch
            if cur and text_width(draw, cand, font) > max_width:
                lines.append(cur)
                cur = ch
            else:
                cur = cand
        if cur or not para:
            lines.append(cur)
    if max_lines is not None and len(lines) > max_lines:
        kept = lines[:max_lines]
        last = kept[-1]
        while last and text_width(draw, last + "…", font) > max_width:
            last = last[:-1]
        kept[-1] = last + "…"
        return kept
    return lines


def draw_wrapped(
    draw: ImageDraw.ImageDraw,
    xy: tuple[int, int],
    text: str,
    font,
    fill,
    max_width: int,
    line_height: int,
    max_lines: Optional[int] = None,
) -> int:
    x, y = xy
    lines = wrap_text(draw, text, font, max_width, max_lines=max_lines)
    for line in lines:
        draw.text((x, y), line, font=font, fill=fill)
        y += line_height
    return y


def round_mask(size: tuple[int, int], radius: int, corners: str = "all") -> Image.Image:
    w, h = size
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    if corners == "all":
        d.rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, fill=255)
    elif corners == "top":
        d.rounded_rectangle((0, 0, w - 1, h + radius), radius=radius, fill=255)
    elif corners == "bottom":
        d.rounded_rectangle((0, -radius, w - 1, h - 1), radius=radius, fill=255)
    elif corners == "left":
        d.rounded_rectangle((0, 0, w + radius, h - 1), radius=radius, fill=255)
    else:
        d.rectangle((0, 0, w - 1, h - 1), fill=255)
    return mask


def paste_cover(
    canvas: Image.Image,
    src: Image.Image,
    box: tuple[int, int, int, int],
    radius: int = 0,
    corners: str = "all",
) -> None:
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    fitted = ImageOps.fit(src, (w, h), method=Image.Resampling.LANCZOS)
    if radius > 0:
        mask = round_mask((w, h), radius, corners=corners)
        canvas.paste(fitted, (x0, y0), mask)
    else:
        canvas.paste(fitted, (x0, y0))


def paste_contain(
    canvas: Image.Image,
    src: Image.Image,
    box: tuple[int, int, int, int],
    bg=(22, 27, 36, 255),
    radius: int = 10,
) -> None:
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    tile = Image.new("RGBA", (w, h), bg)
    contained = ImageOps.contain(src, (w - 16, h - 16), method=Image.Resampling.LANCZOS)
    ox = (w - contained.width) // 2
    oy = (h - contained.height) // 2
    tile.alpha_composite(contained, (ox, oy))
    mask = round_mask((w, h), radius, corners="all")
    canvas.paste(tile, (x0, y0), mask)


def draw_badge(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    text: str,
    font,
    bg,
    fg,
    pad_x: int = 10,
    pad_y: int = 4,
) -> int:
    tw = int(text_width(draw, text, font))
    bbox = font.getbbox(text)
    th = bbox[3] - bbox[1]
    bw = tw + pad_x * 2
    bh = th + pad_y * 2 + 2
    draw.rounded_rectangle((x, y, x + bw, y + bh), radius=6, fill=bg)
    draw.text((x + pad_x, y + pad_y - bbox[1] // 3), text, font=font, fill=fg)
    return x + bw


# ---------- 三平台拼图渲染 ----------

def render_collage(meta: PageMeta, og_img: FetchedImage, tw_img: FetchedImage) -> Image.Image:
    W = 1480
    PAD = 40
    BG = (15, 19, 27, 255)
    SURFACE = (22, 28, 39, 255)
    BORDER = (46, 57, 74, 255)
    TEXT = (238, 243, 247, 255)
    MUTED = (154, 168, 186, 255)
    ACCENT = (91, 201, 212, 255)
    GREEN = (74, 222, 128, 255)
    AMBER = (251, 191, 36, 255)
    RED = (248, 113, 113, 255)

    f_h1 = load_font(26, "bold")
    f_h2 = load_font(18, "bold")
    f_body = load_font(15, "regular")
    f_bold = load_font(15, "bold")
    f_sm = load_font(13, "regular")
    f_sm_b = load_font(13, "bold")
    f_mono = load_font(13, "mono")

    # 域名与文案回退
    parsed_display = urllib.parse.urlparse(meta.og.get("og:url") or meta.canonical or meta.final_url)
    domain = parsed_display.netloc or urllib.parse.urlparse(meta.final_url).netloc
    og_title = meta.og.get("og:title") or meta.title or "(无标题)"
    og_desc = meta.og.get("og:description") or meta.description or "(无描述)"
    og_site = meta.og.get("og:site_name") or domain

    tw_card = (meta.twitter.get("twitter:card") or "summary").lower()
    tw_title = meta.twitter.get("twitter:title") or og_title
    tw_desc = meta.twitter.get("twitter:description") or og_desc
    tw_effective_img = tw_img if tw_img.raw_url else og_img

    # Telegram 规则：优先 og:image，其次 twitter:image
    tg_effective_img = og_img if og_img.raw_url else tw_img
    tg_large_mode = (
        tg_effective_img.ok
        and tg_effective_img.width >= 400
        and tg_effective_img.ratio >= 1.2
    )

    # 补充跨平台差异诊断
    diagnostics = list(meta.warnings)
    if og_img.ok and og_img.ratio < 1.2:
        diagnostics.append(
            f"og:image 为近似方图 ({og_img.width}x{og_img.height}, 比例 {og_img.ratio:.2f})：Telegram 与 Discord 会显示为右上角小方缩略图而非大横图"
        )
    if tw_card == "summary_large_image" and tw_effective_img.ok and tw_effective_img.ratio < 1.3:
        diagnostics.append(
            f"twitter:card 为 summary_large_image，但图片比例仅 {tw_effective_img.ratio:.2f}，X 上下可能被大幅裁切"
        )
    if og_img.raw_url and tw_img.raw_url and og_img.raw_url != tw_img.raw_url:
        diagnostics.append("og:image 与 twitter:image 不同：Telegram / Discord / 微信取 og:image，X 取 twitter:image")
    if not diagnostics:
        diagnostics.append("所有核心 OG / Twitter / Telegram 字段齐全且图片抓取正常。")

    # 先创建足够高的画布，最后按实际内容裁剪
    H_EST = 1700
    canvas = Image.new("RGBA", (W, H_EST), BG)
    draw = ImageDraw.Draw(canvas)

    y = PAD

    # ===== 1. 顶部标题条 =====
    draw.text((PAD, y), "Open Graph · Twitter/X · Telegram 链接预览拼图", font=f_h1, fill=TEXT)
    ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    meta_line = f"Target: {meta.final_url}   |   HTTP {meta.status}   |   Generated {ts}"
    draw.text((PAD, y + 38), meta_line, font=f_mono, fill=MUTED)
    y += 76
    draw.line((PAD, y, W - PAD, y), fill=BORDER, width=1)
    y += 24

    # ===== 2. 上半区：左元数据清单 + 右抓取图片原图核验 =====
    panel_top = y
    left_w = 820
    right_x = PAD + left_w + 24
    right_w = W - PAD - right_x

    # 左侧元数据表格
    meta_rows = [
        ("<title>", meta.title or "(空)"),
        ("canonical", meta.canonical or "(空)"),
        ("og:site_name", meta.og.get("og:site_name", "(空)")),
        ("og:title", meta.og.get("og:title", "(空)")),
        ("og:description", meta.og.get("og:description", "(空)")),
        ("og:url", meta.og.get("og:url", "(空)")),
        ("og:image", meta.og.get("og:image", "(空)")),
        ("twitter:card", meta.twitter.get("twitter:card", "(空)")),
        ("twitter:image", meta.twitter.get("twitter:image", "(空)")),
    ]

    # 预计算左面板高度
    ly = panel_top + 48
    for _, val in meta_rows:
        wrapped = wrap_text(draw, val, f_sm, left_w - 175, max_lines=2)
        ly += max(1, len(wrapped)) * 20 + 8
    ly += 14
    for note in diagnostics:
        wrapped = wrap_text(draw, "• " + note, f_sm, left_w - 40, max_lines=2)
        ly += max(1, len(wrapped)) * 19 + 4
    left_h = ly - panel_top + 16
    right_h = 372
    top_box_h = max(left_h, right_h)

    # 绘制左侧元数据卡
    draw.rounded_rectangle((PAD, panel_top, PAD + left_w, panel_top + top_box_h), radius=12, fill=SURFACE, outline=BORDER, width=1)
    draw.text((PAD + 20, panel_top + 16), "解析元数据 & 跨平台诊断", font=f_h2, fill=ACCENT)

    cy = panel_top + 50
    for key, val in meta_rows:
        draw.text((PAD + 20, cy + 2), key, font=f_mono, fill=MUTED)
        val_color = TEXT if val != "(空)" else (110, 122, 138, 255)
        val_font = f_mono if val.isascii() else f_sm
        cy = draw_wrapped(draw, (PAD + 155, cy), val, val_font, val_color, left_w - 175, 20, max_lines=2) + 6

    cy += 6
    draw.line((PAD + 20, cy, PAD + left_w - 20, cy), fill=BORDER, width=1)
    cy += 12
    for note in diagnostics:
        col = AMBER if ("方图" in note or "不同" in note or "缺少" in note or "反斜杠" in note or "相对路径" in note) else GREEN
        cy = draw_wrapped(draw, (PAD + 20, cy), "• " + note, f_sm, col, left_w - 40, 19, max_lines=2) + 3

    # 绘制右侧原图核验卡
    draw.rounded_rectangle((right_x, panel_top, right_x + right_w, panel_top + top_box_h), radius=12, fill=SURFACE, outline=BORDER, width=1)
    draw.text((right_x + 20, panel_top + 16), "抓取图片原图核验", font=f_h2, fill=ACCENT)

    img_slots = [("og:image", og_img), ("twitter:image", tw_img)]
    sy = panel_top + 52
    slot_h = (top_box_h - 68 - 14) // 2
    for label, fimg in img_slots:
        bx0, by0, bx1, by1 = right_x + 20, sy, right_x + right_w - 20, sy + slot_h
        draw.rounded_rectangle((bx0, by0, bx1, by1), radius=10, fill=(16, 21, 30, 255), outline=BORDER, width=1)
        thumb_w = 170
        tbox = (bx0 + 10, by0 + 10, bx0 + 10 + thumb_w, by1 - 10)
        if fimg.ok and fimg.image is not None:
            paste_contain(canvas, fimg.image, tbox, bg=(26, 33, 46, 255), radius=8)
        else:
            draw.rounded_rectangle(tbox, radius=8, fill=(28, 34, 46, 255), outline=BORDER, width=1)
            msg = "未配置" if fimg.source_mode == "NONE" else "加载失败"
            draw.text((tbox[0] + 52, (tbox[1] + tbox[3]) // 2 - 8), msg, font=f_sm, fill=RED if fimg.source_mode == "FAILED" else MUTED)

        ix = tbox[2] + 16
        iw = bx1 - ix - 12
        draw.text((ix, by0 + 12), label, font=f_bold, fill=TEXT)
        mode_map = {
            "LIVE": ("LIVE 线上直抓", (20, 62, 46, 255), GREEN),
            "LOCAL_FALLBACK": ("LOCAL 本地回退", (66, 52, 18, 255), AMBER),
            "FAILED": ("FAILED 失败", (74, 26, 32, 255), RED),
            "NONE": ("NONE 未设置", (40, 48, 62, 255), MUTED),
        }
        m_text, m_bg, m_fg = mode_map[fimg.source_mode]
        draw_badge(draw, ix, by0 + 38, m_text, f_sm_b, m_bg, m_fg, pad_x=8, pad_y=3)
        if fimg.ok:
            kb = fimg.size_bytes / 1024
            info = f"{fimg.width} × {fimg.height} px  ({fimg.fmt}, {kb:.1f} KB)\n宽高比 {fimg.ratio:.2f}:1"
            draw_wrapped(draw, (ix, by0 + 70), info, f_sm, MUTED, iw, 20, max_lines=3)
        elif fimg.error:
            draw_wrapped(draw, (ix, by0 + 70), fimg.error, f_sm, RED, iw, 18, max_lines=3)
        sy += slot_h + 14

    y = panel_top + top_box_h + 30

    # ===== 3. 下半区：三平台真实预览卡片拼图 =====
    draw.text((PAD, y), "平台分享卡片模拟预览（基于真实抓取图片与字段优先级）", font=f_h2, fill=TEXT)
    y += 34

    gap = 24
    col_w = (W - PAD * 2 - gap * 2) // 3
    cards_top = y
    card_bottoms: list[int] = []

    # ---- Card 1: Telegram (TG) ----
    tx = PAD
    ty = cards_top
    tg_inner_pad = 20
    # 模拟 TG 深色聊天背景面板
    tg_box_h = 540
    # 先动态算内容高度
    tg_bg = (14, 22, 33, 255)
    tg_bubble = (24, 37, 51, 255)
    tg_accent = (100, 181, 246, 255)

    # 预测量 TG 内容
    bubble_x0 = tx + 18
    bubble_x1 = tx + col_w - 18
    bubble_y0 = ty + 54
    text_x0 = bubble_x0 + 22
    if tg_large_mode:
        t_lines = wrap_text(draw, og_title, f_bold, bubble_x1 - text_x0 - 16, max_lines=2)
        d_lines = wrap_text(draw, og_desc, f_sm, bubble_x1 - text_x0 - 16, max_lines=3)
        img_h_tg = int((bubble_x1 - text_x0 - 16) * 0.56)
        preview_h = 22 + len(t_lines) * 21 + len(d_lines) * 19 + 14 + img_h_tg + 10
    else:
        thumb_sz = 68 if tg_effective_img.ok else 0
        tw_avail = bubble_x1 - text_x0 - 16 - (thumb_sz + 14 if thumb_sz else 0)
        t_lines = wrap_text(draw, og_title, f_bold, tw_avail, max_lines=2)
        d_lines = wrap_text(draw, og_desc, f_sm, tw_avail, max_lines=4)
        preview_h = max(thumb_sz + 6, 22 + len(t_lines) * 21 + len(d_lines) * 19 + 6)
    bubble_h = 36 + preview_h + 26

    # 同时给出若使用大图时的高度对比说明
    tg_card_h = max(470, 54 + bubble_h + 88)

    # ---- Card 2: Twitter / X ----
    xx = PAD + col_w + gap
    xy = cards_top
    x_inner_w = col_w - 36
    x_img_h = int(x_inner_w / 1.91) if tw_card == "summary_large_image" else 116
    x_title_lines = wrap_text(draw, tw_title, f_bold, x_inner_w - 28, max_lines=2)
    x_desc_lines = wrap_text(draw, tw_desc, f_sm, x_inner_w - 28, max_lines=2)
    if tw_card == "summary_large_image":
        x_preview_h = x_img_h + 16 + len(x_title_lines) * 21 + len(x_desc_lines) * 19 + 24
    else:
        x_preview_h = max(116, 24 + len(x_title_lines) * 21 + len(x_desc_lines) * 19 + 22)
    x_card_h = max(470, 54 + x_preview_h + 76)

    # ---- Card 3: Open Graph / Discord Embed ----
    ox = PAD + (col_w + gap) * 2
    oy = cards_top
    og_is_wide = og_img.ok and og_img.ratio >= 1.25
    og_inner_w = col_w - 36
    og_embed_pad = 18
    if og_is_wide:
        og_t_lines = wrap_text(draw, og_title, f_bold, og_inner_w - og_embed_pad * 2 - 4, max_lines=2)
        og_d_lines = wrap_text(draw, og_desc, f_sm, og_inner_w - og_embed_pad * 2 - 4, max_lines=3)
        og_img_h = int((og_inner_w - og_embed_pad * 2 - 4) * 0.54)
        og_embed_h = 34 + len(og_t_lines) * 21 + len(og_d_lines) * 19 + 16 + og_img_h + 18
    else:
        thumb_d = 84 if og_img.ok else 0
        og_avail = og_inner_w - og_embed_pad * 2 - 4 - (thumb_d + 14 if thumb_d else 0)
        og_t_lines = wrap_text(draw, og_title, f_bold, og_avail, max_lines=2)
        og_d_lines = wrap_text(draw, og_desc, f_sm, og_avail, max_lines=4)
        og_embed_h = max(thumb_d + 30, 34 + len(og_t_lines) * 21 + len(og_d_lines) * 19 + 20)
    og_card_h = max(470, 54 + og_embed_h + 76)

    unified_h = max(tg_card_h, x_card_h, og_card_h)

    # === 实际绘制 Card 1: Telegram ===
    draw.rounded_rectangle((tx, ty, tx + col_w, ty + unified_h), radius=12, fill=tg_bg, outline=BORDER, width=1)
    draw.text((tx + 18, ty + 16), "Telegram (TG)", font=f_h2, fill=tg_accent)
    tg_mode_tag = "大图模式" if tg_large_mode else "紧凑方图模式"
    draw_badge(draw, tx + col_w - 116, ty + 15, tg_mode_tag, f_sm_b, (24, 52, 78, 255), tg_accent, pad_x=8, pad_y=3)

    # TG 气泡
    draw.rounded_rectangle((bubble_x0, bubble_y0, bubble_x1, bubble_y0 + bubble_h), radius=12, fill=tg_bubble)
    draw.text((bubble_x0 + 14, bubble_y0 + 10), meta.og.get("og:url") or meta.final_url, font=f_mono, fill=tg_accent)

    # TG 左侧蓝竖线 + 预览区
    py0 = bubble_y0 + 36
    py1 = py0 + preview_h
    draw.rounded_rectangle((bubble_x0 + 14, py0, bubble_x0 + 17, py1), radius=2, fill=tg_accent)

    pcy = py0
    draw.text((text_x0, pcy), og_site, font=f_sm_b, fill=tg_accent)
    pcy += 22
    if tg_large_mode:
        pcy = draw_wrapped(draw, (text_x0, pcy), og_title, f_bold, TEXT, bubble_x1 - text_x0 - 16, 21, max_lines=2)
        pcy = draw_wrapped(draw, (text_x0, pcy + 2), og_desc, f_sm, (206, 216, 226, 255), bubble_x1 - text_x0 - 16, 19, max_lines=3)
        pcy += 10
        img_h_tg = int((bubble_x1 - text_x0 - 16) * 0.56)
        if tg_effective_img.ok and tg_effective_img.image is not None:
            paste_cover(canvas, tg_effective_img.image, (text_x0, pcy, bubble_x1 - 16, pcy + img_h_tg), radius=8)
    else:
        thumb_sz = 68 if tg_effective_img.ok else 0
        tw_avail = bubble_x1 - text_x0 - 16 - (thumb_sz + 14 if thumb_sz else 0)
        pcy = draw_wrapped(draw, (text_x0, pcy), og_title, f_bold, TEXT, tw_avail, 21, max_lines=2)
        draw_wrapped(draw, (text_x0, pcy + 2), og_desc, f_sm, (206, 216, 226, 255), tw_avail, 19, max_lines=4)
        if tg_effective_img.ok and tg_effective_img.image is not None:
            paste_cover(canvas, tg_effective_img.image, (bubble_x1 - 14 - thumb_sz, py0 + 2, bubble_x1 - 14, py0 + 2 + thumb_sz), radius=8)

    # 气泡右下角时间戳
    draw.text((bubble_x1 - 52, bubble_y0 + bubble_h - 20), "14:05", font=f_sm, fill=(116, 138, 160, 255))

    # 底部说明
    tg_hint = (
        f"图片源：{'og:image' if og_img.raw_url else 'twitter:image'}"
        + (f" ({tg_effective_img.width}x{tg_effective_img.height})" if tg_effective_img.ok else " (无)")
        + "\nTG 优先读取 og:image；若想在 TG 显示大横图，需将 og:image 改为横图 (如 1200x630)"
    )
    draw_wrapped(draw, (tx + 18, ty + unified_h - 68), tg_hint, f_sm, MUTED, col_w - 36, 18, max_lines=3)
    card_bottoms.append(ty + unified_h)

    # === 实际绘制 Card 2: Twitter / X ===
    draw.rounded_rectangle((xx, xy, xx + col_w, xy + unified_h), radius=12, fill=(12, 14, 18, 255), outline=BORDER, width=1)
    draw.text((xx + 18, xy + 16), "Twitter / X", font=f_h2, fill=TEXT)
    draw_badge(draw, xx + col_w - 178, xy + 15, tw_card, f_sm_b, (32, 38, 48, 255), MUTED, pad_x=8, pad_y=3)

    cx0, cy0 = xx + 18, xy + 54
    cx1 = xx + col_w - 18
    if tw_card == "summary_large_image":
        cy1 = cy0 + x_preview_h
        draw.rounded_rectangle((cx0, cy0, cx1, cy1), radius=14, fill=(18, 21, 26, 255), outline=(47, 51, 54, 255), width=1)
        if tw_effective_img.ok and tw_effective_img.image is not None:
            paste_cover(canvas, tw_effective_img.image, (cx0 + 1, cy0 + 1, cx1 - 1, cy0 + x_img_h), radius=13, corners="top")
        else:
            draw.rounded_rectangle((cx0 + 1, cy0 + 1, cx1 - 1, cy0 + x_img_h), radius=13, fill=(28, 32, 38, 255))
        # 左下角域名角标（X 风格）
        draw_badge(draw, cx0 + 12, cy0 + x_img_h - 32, domain, f_sm, (0, 0, 0, 195), TEXT, pad_x=8, pad_y=3)
        ty_x = cy0 + x_img_h + 12
        ty_x = draw_wrapped(draw, (cx0 + 14, ty_x), tw_title, f_bold, TEXT, x_inner_w - 28, 21, max_lines=2)
        draw_wrapped(draw, (cx0 + 14, ty_x + 3), tw_desc, f_sm, MUTED, x_inner_w - 28, 19, max_lines=2)
    else:
        cy1 = cy0 + x_preview_h
        draw.rounded_rectangle((cx0, cy0, cx1, cy1), radius=14, fill=(18, 21, 26, 255), outline=(47, 51, 54, 255), width=1)
        sq = cy1 - cy0 - 2
        if tw_effective_img.ok and tw_effective_img.image is not None:
            paste_cover(canvas, tw_effective_img.image, (cx0 + 1, cy0 + 1, cx0 + 1 + sq, cy1 - 1), radius=13, corners="left")
        tx_r = cx0 + sq + 14
        tw_r = cx1 - tx_r - 12
        draw.text((tx_r, cy0 + 12), domain, font=f_sm, fill=MUTED)
        ty_x = draw_wrapped(draw, (tx_r, cy0 + 32), tw_title, f_bold, TEXT, tw_r, 21, max_lines=2)
        draw_wrapped(draw, (tx_r, ty_x + 2), tw_desc, f_sm, MUTED, tw_r, 19, max_lines=2)

    x_hint = (
        f"图片源：{'twitter:image' if tw_img.raw_url else 'og:image (fallback)'}"
        + (f" ({tw_effective_img.width}x{tw_effective_img.height})" if tw_effective_img.ok else " (无)")
        + "\nX 优先使用 twitter:card 与 twitter:image，按 1.91:1 裁切"
    )
    draw_wrapped(draw, (xx + 18, xy + unified_h - 68), x_hint, f_sm, MUTED, col_w - 36, 18, max_lines=3)
    card_bottoms.append(xy + unified_h)

    # === 实际绘制 Card 3: Open Graph / Discord ===
    draw.rounded_rectangle((ox, oy, ox + col_w, oy + unified_h), radius=12, fill=(30, 31, 34, 255), outline=BORDER, width=1)
    draw.text((ox + 18, oy + 16), "Open Graph / Discord", font=f_h2, fill=(148, 155, 255, 255))
    og_tag = "横图 Embed" if og_is_wide else "方图 Thumbnail"
    draw_badge(draw, ox + col_w - 130, oy + 15, og_tag, f_sm_b, (43, 45, 58, 255), (179, 184, 255, 255), pad_x=8, pad_y=3)

    ex0, ey0 = ox + 18, oy + 54
    ex1, ey1 = ox + col_w - 18, oy + 54 + og_embed_h
    draw.rounded_rectangle((ex0, ey0, ex1, ey1), radius=8, fill=(43, 45, 49, 255))
    draw.rounded_rectangle((ex0, ey0, ex0 + 4, ey1), radius=2, fill=ACCENT)

    ec_x = ex0 + 18
    ec_y = ey0 + 12
    draw.text((ec_x, ec_y), og_site, font=f_sm, fill=(181, 186, 193, 255))
    ec_y += 22
    if og_is_wide:
        ec_y = draw_wrapped(draw, (ec_x, ec_y), og_title, f_bold, (0, 168, 252, 255), og_inner_w - 36, 21, max_lines=2)
        ec_y = draw_wrapped(draw, (ec_x, ec_y + 4), og_desc, f_sm, (219, 222, 225, 255), og_inner_w - 36, 19, max_lines=3)
        ec_y += 12
        og_img_h = int((og_inner_w - 36) * 0.54)
        if og_img.ok and og_img.image is not None:
            paste_cover(canvas, og_img.image, (ec_x, ec_y, ex1 - 18, ec_y + og_img_h), radius=6)
    else:
        thumb_d = 84 if og_img.ok else 0
        og_avail = og_inner_w - 36 - (thumb_d + 14 if thumb_d else 0)
        ec_y = draw_wrapped(draw, (ec_x, ec_y), og_title, f_bold, (0, 168, 252, 255), og_avail, 21, max_lines=2)
        draw_wrapped(draw, (ec_x, ec_y + 4), og_desc, f_sm, (219, 222, 225, 255), og_avail, 19, max_lines=4)
        if og_img.ok and og_img.image is not None:
            paste_cover(canvas, og_img.image, (ex1 - 16 - thumb_d, ey0 + 14, ex1 - 16, ey0 + 14 + thumb_d), radius=8)

    og_hint = (
        f"图片源：og:image"
        + (f" ({og_img.width}x{og_img.height})" if og_img.ok else " (无)")
        + "\nDiscord / 微信 / QQ 以 og:* 为准；1:1 头像适合小卡，横图适合大卡"
    )
    draw_wrapped(draw, (ox + 18, oy + unified_h - 68), og_hint, f_sm, MUTED, col_w - 36, 18, max_lines=3)
    card_bottoms.append(oy + unified_h)

    final_h = max(card_bottoms) + PAD
    return canvas.crop((0, 0, W, final_h)).convert("RGB")


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="解析目标网页的 OG / Twitter / Telegram 元数据并生成预览拼图")
    ap.add_argument("url", help="目标 URL，例如 http://localhost:8080")
    ap.add_argument("-o", "--out", default="og-preview.png", help="输出 PNG 路径（默认 og-preview.png）")
    ap.add_argument("--no-fallback-local", action="store_true", help="禁用图片抓取失败时的本地 origin 回退")
    ap.add_argument("--json", action="store_true", dest="as_json", help="在终端以 JSON 打印解析结果")
    args = ap.parse_args(argv)

    meta = parse_page(args.url)
    fallback = not args.no_fallback_local

    og_img = fetch_preview_image(meta.og.get("og:image", ""), meta.final_url, fallback_local=fallback)
    tw_raw = meta.twitter.get("twitter:image", "")
    if tw_raw and tw_raw == meta.og.get("og:image", ""):
        tw_img = og_img
    else:
        tw_img = fetch_preview_image(tw_raw, meta.final_url, fallback_local=fallback)

    collage = render_collage(meta, og_img, tw_img)
    out_path = Path(args.out).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    collage.save(out_path, format="PNG", optimize=True)

    summary = {
        "url": meta.final_url,
        "status": meta.status,
        "title": meta.title,
        "description": meta.description,
        "canonical": meta.canonical,
        "og": meta.og,
        "twitter": meta.twitter,
        "images": {
            "og:image": {
                "raw": og_img.raw_url,
                "resolved": og_img.resolved_url,
                "mode": og_img.source_mode,
                "size": f"{og_img.width}x{og_img.height}" if og_img.ok else None,
                "format": og_img.fmt or None,
                "error": og_img.error or None,
            },
            "twitter:image": {
                "raw": tw_img.raw_url,
                "resolved": tw_img.resolved_url,
                "mode": tw_img.source_mode,
                "size": f"{tw_img.width}x{tw_img.height}" if tw_img.ok else None,
                "format": tw_img.fmt or None,
                "error": tw_img.error or None,
            },
        },
        "telegram": {
            "site_name": meta.og.get("og:site_name") or urllib.parse.urlparse(meta.final_url).netloc,
            "title": meta.og.get("og:title") or meta.title,
            "description": meta.og.get("og:description") or meta.description,
            "image_source": "og:image" if og_img.raw_url else ("twitter:image" if tw_img.raw_url else None),
            "layout": "large" if (og_img.ok and og_img.width >= 400 and og_img.ratio >= 1.2) else "compact_thumbnail",
        },
        "warnings": meta.warnings,
        "output": str(out_path),
    }

    if args.as_json:
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    else:
        print(f"URL: {meta.final_url} (HTTP {meta.status})")
        print(f"Title: {meta.title}")
        print(f"OG: {json.dumps(meta.og, ensure_ascii=False)}")
        print(f"Twitter: {json.dumps(meta.twitter, ensure_ascii=False)}")
        print(f"Telegram 渲染形态: {summary['telegram']['layout']} (图片源: {summary['telegram']['image_source']})")
        print(f"og:image -> {og_img.source_mode} {og_img.width}x{og_img.height} ({og_img.fmt}) {og_img.error}")
        print(f"twitter:image -> {tw_img.source_mode} {tw_img.width}x{tw_img.height} ({tw_img.fmt}) {tw_img.error}")
        if meta.warnings:
            print("Warnings:", "; ".join(meta.warnings))
        print(f"拼图已保存: {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
