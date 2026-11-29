from PIL import Image
for src, name, box in [
    ("rail5-1440-light", "crop2-edge", (560, 78, 1000, 122)),
    ("rail5-1440-panned", "crop2-panned", (240, 78, 700, 122)),
    ("rail5-1440-offtoday", "crop2-offtoday", (240, 78, 1200, 122)),
]:
    im = Image.open(rf".scratch/shots/{src}.png")
    c = im.crop(box)
    scale = 3 if "offtoday" not in name else 1.6
    c = c.resize((int(c.width * scale), int(c.height * scale)), Image.LANCZOS)
    c.save(rf".scratch/shots/{name}.png")
    print(name, c.size)
