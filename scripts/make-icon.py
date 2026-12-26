#!/usr/bin/env python3
"""Generate gold/black bundle icons (PNG + ICO) with stdlib only.

Binary icons are generated in CI instead of committed, so the repo stays
text-only. Draws a dark rounded square with a gold diamond + dot.
"""
import struct, zlib, os

def png(size):
    rows = []
    c = size / 2
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            # rounded-corner mask
            m = size * 0.08
            dx = max(m - x, x - (size - 1 - m), 0)
            dy = max(m - y, y - (size - 1 - m), 0)
            if dx * dx + dy * dy > m * m:
                row += bytes((0, 0, 0, 0)); continue
            d = abs(x - c) + abs(y - c)  # diamond distance
            if d < size * 0.10:
                px = (240, 200, 90, 255)       # gold center dot
            elif d < size * 0.34:
                px = (201, 162, 39, 255)       # gold diamond
            elif d < size * 0.40:
                px = (120, 95, 25, 255)        # darker gold rim
            else:
                px = (16, 13, 10, 255)         # near-black
            row += bytes(px)
        rows.append(bytes(row))
    raw = b''.join(rows)
    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    ihdr = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr)
            + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))

def ico(png_bytes, size=256):
    # ICO with PNG-compressed image (Vista+); size byte 0 means 256.
    header = struct.pack('<HHH', 0, 1, 1)
    entry = struct.pack('<BBBBHHII', 0, 0, 0, 0, 1, 32, len(png_bytes), len(header) + 16)
    return header + entry + png_bytes

os.makedirs('src-tauri/icons', exist_ok=True)
for name, size in [('32x32.png', 32), ('128x128.png', 128), ('128x128@2x.png', 256), ('icon.png', 512)]:
    open(f'src-tauri/icons/{name}', 'wb').write(png(size))
open('src-tauri/icons/icon.ico', 'wb').write(ico(png(256)))
print('icons generated in src-tauri/icons/')
