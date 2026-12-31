"""Колоды из общей базы картинок.

База — картинки cards/1.jpg, cards/2.jpg … и описания к ним в base/cards.js: загадки, темы, оценки от 1 до 10.
Посмотреть её, поискать в ней и удалить лишнее — base/index.html. Колода — это номера карт, одна карта может быть в нескольких.

python3 cards.py        — собрать колоды заново (decks.js) после правки DECKS или описаний и обновить маленькие копии карт
python3 cards.py папка  — сначала добавить в базу картинки из папки (macOS), темой у них станет имя папки
"""
import json
import re
import subprocess
import sys
from pathlib import Path

SIZE = 100  # столько карт берётся в колоду по темам, самые интересные
ADULT = {'18+', 'Эротика'}  # карты с этими темами бывают только в колодах, где названа одна из них

# Код колоды, название на двух языках и её карты: номера или темы. Первая колода выбрана по умолчанию
DECKS = [
    ('main', 'Основная', 'Main', range(1, 101)),
    ('best', 'Лучшие', 'The best', ''),
    ('funny', 'Смешное', 'Funny', 'Смешное, Сатира, Чёрный юмор, Рассеянность, Неудача'),
    ('strange', 'Странное', 'Strange', 'Странное, Обман зрения, Хаос, Маскарад, Отражение, Противоположности'),
    ('scary', 'Страшное', 'Scary', 'Страх, Чудовища, Демоны, Призраки, Скелет, Ведьмы, Смерть, Тревога, Ловушка'),
    ('love', 'Любовь и дружба', 'Love and friendship', 'Любовь, Двое, Семья, Дружба, Забота, Ссора, Ревность'),
    ('dreams', 'Мечты и тишина', 'Dreams and silence', 'Мечта, Тишина, Покой, Одиночество, Мысли, Грусть, Ожидание'),
    ('night', 'Ночь', 'Night', 'Ночь, Луна, Звёзды, Космос, Сон, Тень'),
    ('sea', 'Море', 'Sea', 'Море, Вода, Река, Корабль, Лодка, Рыбы, Маяк'),
    ('nature', 'Природа', 'Nature', 'Природа, Лес, Горы, Дерево, Цветы, Сад, Зима, Весна, Лето, Осень'),
    ('animals', 'Звери и птицы', 'Animals', 'Животные, Птицы, Кошки, Лиса, Волк, Медведь, Конь, Насекомые'),
    ('road', 'В пути', 'On the road', 'Дорога, Путешествие, Полёт, Побег, Спешка, Лодка, Корабль'),
    ('party', 'Праздник', 'Party', 'Праздник, Новый год, Музыка, Танец, Веселье, Цирк, Театр, Гости, Игра'),
    ('japan', 'Япония', 'Japan', range(101, 201)),
    ('tales', 'Сказки', 'Fairy tales', range(201, 301)),
    ('painting', 'Живопись', 'Paintings', range(301, 401)),
    ('curio', 'Кунсткамера', 'Cabinet of curiosities', range(401, 501)),
    ('fair', 'Ярмарка чудес', 'Fair of wonders', range(501, 601)),
    ('kids', 'Детская', 'For children', range(601, 701)),
    ('magic', 'Волшебный лес', 'Enchanted forest', range(701, 801)),
    ('adult', 'Взрослое', 'Adult', '18+'),
    ('erotic', 'Эротика', 'Erotica', 'Эротика, Флирт'),
]

ROOT = Path(__file__).parent
BASE = ROOT / 'base/cards.js'
CARDS = ROOT / 'cards'
SMALL = 100, 150  # маленькие копии для стола и руки. Поменяли размер — удалите папку cards/small и запустите cards.py
START = '// Описания карт. Номер карты — имя картинки в cards/\nconst base = '


def to_json(value):
    return json.dumps(value, ensure_ascii=False)


def sips(*args):
    return subprocess.run(['sips', *map(str, args)], check=True, capture_output=True, text=True).stdout


def shrink(n):
    """Маленькая копия карты: середина в пропорции 2 к 3. Есть и не старше самой карты — делать нечего."""
    card, small = CARDS / f'{n}.jpg', CARDS / 'small' / f'{n}.jpg'
    if small.exists() and small.stat().st_mtime >= card.stat().st_mtime:
        return
    small.parent.mkdir(exist_ok=True)
    width, height = map(int, re.findall(r'pixel\w+: (\d+)', sips('-g', 'pixelWidth', '-g', 'pixelHeight', card)))
    w, h = SMALL
    side = ('--resampleHeight', h) if width * h > height * w else ('--resampleWidth', w)
    sips(*side, '-c', h, w, '-s', 'formatOptions', '60', card, '--out', small)


def add(cards, folder):
    images = sorted(p for p in folder.iterdir() if p.suffix.lower() in ('.jpg', '.jpeg', '.png', '.webp', '.heic'))
    for n, p in enumerate(images, cards[-1]['n'] + 1):
        sips('-Z', '1000', '-s', 'format', 'jpeg', '-s', 'formatOptions', '60', p, '--out', CARDS / f'{n}.jpg')
        cards.append({'n': n, 'title': p.stem, 'artist': '', 'year': '', 'link': '', 'text': '', 'riddles': [],
                      'themes': [folder.name], 'interest': 5, 'depth': 5})
    # Каждое поле с новой строки: так описания удобно править руками
    BASE.write_text(START + '[' + ', '.join(
        '{\n' + ',\n'.join(f'    {to_json(k)}: {to_json(v)}' for k, v in q.items()) + '\n}' for q in cards) + '];\n')
    print(f'Новые карты: {len(images)}. Тема «{folder.name}», впишите её в DECKS')


def pick(cards, source):
    if isinstance(source, range):
        return [q['n'] for q in cards if q['n'] in source]
    themes = {q for q in source.split(', ') if q}
    found = [q for q in cards if (not themes or themes & set(q['themes'])) and (ADULT & themes or not ADULT & set(q['themes']))]
    found.sort(key=lambda q: -q['interest'] - q['depth'])
    return sorted(q['n'] for q in found[:SIZE])


if __name__ == '__main__':
    cards = json.loads(BASE.read_text().removeprefix(START).rstrip(';\n'))
    if len(sys.argv) > 1:
        add(cards, Path(sys.argv[1]).resolve())

    for q in cards:
        shrink(q['n'])

    lines = []
    for id, ru, en, source in DECKS:
        numbers = pick(cards, source)
        lines.append(f'    {{id: "{id}", ru: "{ru}", en: "{en}", cards: {numbers}}}')
        print(f'{ru}: {len(numbers)}')
    (ROOT / 'decks.js').write_text(
        '// Колоды: номера карт из общей базы. Собирает cards.py\nconst decks = [\n' + ',\n'.join(lines) + '\n];\n')
