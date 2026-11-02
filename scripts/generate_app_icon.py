import os
import math
from PIL import Image, ImageDraw, ImageFont, ImageFilter

def create_icon():
    S = 1024
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 1. Subtle drop shadow for the squircle icon badge
    shadow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    s_draw = ImageDraw.Draw(shadow)
    s_draw.rounded_rectangle([70, 80, 954, 964], radius=210, fill=(0, 0, 0, 140))
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=28))
    img.paste(shadow, (0, 0), shadow)

    # 2. Outer squircle badge background with vertical gradient
    badge = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    b_draw = ImageDraw.Draw(badge)
    b_draw.rounded_rectangle([64, 64, 960, 960], radius=210, fill=(24, 28, 36, 255))
    
    # Gradient overlay
    grad = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    g_draw = ImageDraw.Draw(grad)
    for y in range(64, 960):
        t = (y - 64) / (960 - 64)
        # Deep blue-grey gradient: (30, 41, 59) -> (15, 23, 42)
        r = int(30 * (1 - t) + 12 * t)
        g = int(45 * (1 - t) + 18 * t)
        b = int(68 * (1 - t) + 32 * t)
        g_draw.line([(64, y), (960, y)], fill=(r, g, b, 255))
    
    # Mask gradient to badge squircle
    mask = Image.new('L', (S, S), 0)
    m_draw = ImageDraw.Draw(mask)
    m_draw.rounded_rectangle([64, 64, 960, 960], radius=210, fill=255)
    img.paste(grad, (0, 0), mask)

    # Subtle cyan border accent
    b_border = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    bb_draw = ImageDraw.Draw(b_border)
    bb_draw.rounded_rectangle([64, 64, 960, 960], radius=210, outline=(56, 189, 248, 160), width=6)
    img.paste(b_border, (0, 0), b_border)

    # 3. Label (emerging from printer slot upward)
    # White label paper sticking out at top: x: 260 to 764, y: 150 to 520
    label_w = 504
    label_x = (S - label_w) // 2
    
    # Label shadow behind
    l_shadow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ls_draw = ImageDraw.Draw(l_shadow)
    ls_draw.rounded_rectangle([label_x - 10, 160, label_x + label_w + 10, 530], radius=36, fill=(0, 0, 0, 160))
    l_shadow = l_shadow.filter(ImageFilter.GaussianBlur(radius=20))
    img.paste(l_shadow, (0, 0), l_shadow)

    # Label paper body
    l_paper = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    lp_draw = ImageDraw.Draw(l_paper)
    lp_draw.rounded_rectangle([label_x, 150, label_x + label_w, 520], radius=32, fill=(255, 255, 255, 255))
    
    # Draw label border (fine inner border like our apothecary template!)
    lp_draw.rounded_rectangle([label_x + 18, 168, label_x + label_w - 18, 480], radius=20, outline=(15, 23, 42, 255), width=6)

    # Draw Barcode on the label
    bc_y1, bc_y2 = 200, 310
    bc_x = label_x + 48
    bars = [10, 6, 16, 6, 8, 12, 18, 8, 14, 6, 10, 16, 6, 14, 8, 10, 6, 18, 6, 12, 14, 6, 10, 16, 8, 12, 6, 14, 10, 6]
    for i, w in enumerate(bars):
        if i % 2 == 0:
            lp_draw.rectangle([bc_x, bc_y1, bc_x + w, bc_y2], fill=(15, 23, 42, 255))
        bc_x += w + 6
        if bc_x >= label_x + label_w - 48:
            break

    # Text "NIIMBOT B1" / "STUDIO" on the label
    # Draw stylized geometric "B1" badge
    badge_box = [label_x + 60, 340, label_x + label_w - 60, 440]
    lp_draw.rounded_rectangle(badge_box, radius=16, fill=(15, 23, 42, 255))

    # Try loading Arial or default font for "B1 STUDIO"
    try:
        font_b1 = ImageFont.truetype("arialbd.ttf", 64)
        font_sub = ImageFont.truetype("arial.ttf", 26)
    except:
        font_b1 = ImageFont.load_default()
        font_sub = font_b1

    lp_draw.text((label_x + label_w // 2, 372), "B1 STUDIO", font=font_b1, fill=(255, 255, 255, 255), anchor="mm")
    lp_draw.text((label_x + label_w // 2, 460), "THERMAL LABEL DESIGNER", font=font_sub, fill=(15, 23, 42, 255), anchor="mm")

    img.paste(l_paper, (0, 0), l_paper)

    # 4. Printer Body (covers lower part of label)
    # x: 170 to 854, y: 460 to 860, radius: 50
    pr_w = 700
    pr_x = (S - pr_w) // 2
    pr_y = 470
    pr_h = 390
    
    # Printer Shadow
    pr_shadow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    prs_draw = ImageDraw.Draw(pr_shadow)
    prs_draw.rounded_rectangle([pr_x - 10, pr_y - 5, pr_x + pr_w + 10, pr_y + pr_h + 20], radius=55, fill=(0, 0, 0, 180))
    pr_shadow = pr_shadow.filter(ImageFilter.GaussianBlur(radius=25))
    img.paste(pr_shadow, (0, 0), pr_shadow)

    # Printer Body
    pr_body = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    pr_draw = ImageDraw.Draw(pr_body)
    # Printer gradient: metallic slate
    for y in range(pr_y, pr_y + pr_h):
        t = (y - pr_y) / pr_h
        r = int(51 * (1 - t) + 30 * t)
        g = int(65 * (1 - t) + 41 * t)
        b = int(85 * (1 - t) + 59 * t)
        pr_draw.line([(pr_x, y), (pr_x + pr_w, y)], fill=(r, g, b, 255))
    
    pr_mask = Image.new('L', (S, S), 0)
    prm_draw = ImageDraw.Draw(pr_mask)
    prm_draw.rounded_rectangle([pr_x, pr_y, pr_x + pr_w, pr_y + pr_h], radius=50, fill=255)
    img.paste(pr_body, (0, 0), pr_mask)

    # Printer Top Lip / Feed Slot
    draw.rounded_rectangle([pr_x + 30, pr_y + 10, pr_x + pr_w - 30, pr_y + 40], radius=15, fill=(15, 23, 42, 255))
    # Teeth / serrated tear-off edge simulation
    tear_y = pr_y + 24
    for tx in range(pr_x + 50, pr_x + pr_w - 50, 16):
        draw.line([(tx, tear_y - 4), (tx + 8, tear_y + 4)], fill=(100, 116, 139, 255), width=2)
        draw.line([(tx + 8, tear_y + 4), (tx + 16, tear_y - 4)], fill=(100, 116, 139, 255), width=2)

    # Printer Accent Bevel Edge
    draw.rounded_rectangle([pr_x, pr_y, pr_x + pr_w, pr_y + pr_h], radius=50, outline=(148, 163, 184, 180), width=4)

    # 5. Front Controls & Details
    # Status LED with Emerald Glow
    led_x, led_y = pr_x + 100, pr_y + 180
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    g_draw = ImageDraw.Draw(glow)
    g_draw.circle((led_x, led_y), 45, fill=(16, 185, 129, 90))
    g_draw.circle((led_x, led_y), 25, fill=(52, 211, 153, 180))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=12))
    img.paste(glow, (0, 0), glow)
    draw.circle((led_x, led_y), 18, fill=(16, 185, 129, 255), outline=(255, 255, 255, 220), width=4)

    # LED Label: "STATUS"
    draw.text((led_x, led_y + 36), "ONLINE", font=font_sub, fill=(148, 163, 184, 255), anchor="mm")

    # Power / Feed button
    btn_x, btn_y = pr_x + pr_w - 120, pr_y + 180
    draw.circle((btn_x, btn_y), 44, fill=(30, 41, 59, 255), outline=(100, 116, 139, 255), width=5)
    draw.circle((btn_x, btn_y), 32, fill=(15, 23, 42, 255))
    # Power icon arc + line
    draw.arc([btn_x - 16, btn_y - 16, btn_x + 16, btn_y + 16], start=45, end=315, fill=(56, 189, 248, 255), width=4)
    draw.line([(btn_x, btn_y - 20), (btn_x, btn_y - 6)], fill=(56, 189, 248, 255), width=4)
    draw.text((btn_x, btn_y + 60), "FEED", font=font_sub, fill=(148, 163, 184, 255), anchor="mm")

    # Center Brand / Model Plate
    plate_x1 = pr_x + 220
    plate_x2 = pr_x + pr_w - 220
    plate_y1 = pr_y + 140
    plate_y2 = pr_y + 240
    draw.rounded_rectangle([plate_x1, plate_y1, plate_x2, plate_y2], radius=16, fill=(15, 23, 42, 200), outline=(71, 85, 105, 200), width=3)
    
    try:
        font_logo = ImageFont.truetype("arialbd.ttf", 36)
        font_model = ImageFont.truetype("arialbd.ttf", 20)
    except:
        font_logo = font_b1
        font_model = font_sub

    draw.text(((plate_x1 + plate_x2) // 2, plate_y1 + 34), "NIIMBOT", font=font_logo, fill=(248, 250, 252, 255), anchor="mm")
    draw.text(((plate_x1 + plate_x2) // 2, plate_y1 + 72), "MODEL B1 • 203 DPI", font=font_model, fill=(56, 189, 248, 255), anchor="mm")

    # Base ventilation / grip lines
    for vy in range(pr_y + 290, pr_y + 350, 16):
        draw.line([(pr_x + 180, vy), (pr_x + pr_w - 180, vy)], fill=(30, 41, 59, 255), width=6)

    # Ensure output dirs
    os.makedirs('assets', exist_ok=True)
    os.makedirs('frontend/public', exist_ok=True)

    # Save PNG master
    png_path = 'assets/icon.png'
    img.save(png_path, 'PNG')
    print(f'Saved PNG icon: {png_path}')

    # Also copy to frontend/public/app-icon.png for web favicon/app icon
    img.resize((192, 192), Image.Resampling.LANCZOS).save('frontend/public/icon-192.png', 'PNG')
    img.resize((512, 512), Image.Resampling.LANCZOS).save('frontend/public/icon-512.png', 'PNG')

    # Save Multi-resolution ICO (256, 128, 64, 48, 32, 16)
    ico_path = 'assets/icon.ico'
    ico_sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)]
    img.save(ico_path, format='ICO', sizes=ico_sizes)
    print(f'Saved multi-size ICO: {ico_path}')

if __name__ == '__main__':
    create_icon()
