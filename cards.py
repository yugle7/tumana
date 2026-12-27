"""Собирает колоду: python3 cards.py папка_с_картинками (macOS)

Уменьшает картинки до 1000 px, сохраняет как cards/1.jpg, cards/2.jpg … и записывает их число в data.js.
Прежняя колода заменяется, поэтому задачки (puzzles в data.js) нужно составить заново. Лучше всего вертикальные картинки 2:3, остальные в сетке обрезаются по краям.
"""
import re
import subprocess
import sys
from pathlib import Path

root = Path(__file__).parent
images = sorted(p for p in Path(sys.argv[1]).iterdir()
                if p.suffix.lower() in ('.jpg', '.jpeg', '.png', '.webp', '.heic'))
if len(images) < 18:
    sys.exit(f'Картинок {len(images)}, а нужно хотя бы 18: по 6 на троих')

for p in (root / 'cards').glob('*.jpg'):
    p.unlink()
for i, p in enumerate(images, 1):
    subprocess.run(['sips', '-Z', '1000', '-s', 'format', 'jpeg', '-s', 'formatOptions', '80',
                    p, '--out', root / 'cards' / f'{i}.jpg'], check=True, stdout=subprocess.DEVNULL)

data = root / 'data.js'
text = re.sub(r'CARDS = \d+', f'CARDS = {len(images)}', data.read_text())
data.write_text(re.sub(r'DECK = (\d+)', lambda m: f'DECK = {int(m[1]) + 1}', text))
print('Карт:', len(images))
print('Задачки в data.js составлены по прежним картинкам: обновите puzzles')
