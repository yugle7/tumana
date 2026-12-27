"""Один запрос приложения: {action, room, key, ...} → то, что видит игрок, или {error}.

update(id, change) — хранилище: в одной транзакции читает комнату (или None), передаёт её в change
и сохраняет то, что change вернула (None — не сохранять).
"""
import json
import random

import game


def main(data, update, now):
    action = data['action']
    key = str(data['key'])[:64]
    name = str(data.get('name', '')).strip()[:20]
    if action in ('create', 'join') and not (name and key):
        return {'error': 'name'}

    res = {}

    def change(room):
        res.clear()  # транзакция могла повториться
        if action == 'create':
            if room:
                return None
            room = game.new_room(id, max(0, min(1000, int(data['cards']))))
        elif not room:
            res['error'] = 'room'
            return None

        before = json.dumps(room)
        game.tick(room, now)
        if action in ('create', 'join'):
            error = game.join(room, key, name, now)
            if error:
                res['error'] = error
        else:
            i = find(room, key)
            if i is not None:
                game.act(room, i, action, data, now)

        changed = json.dumps(room) != before
        room['v'] += changed
        i = find(room, key)
        if i is not None:
            res.update(game.view(room, i, now))
        elif not res:
            res['error'] = 'out'
        return room if changed else None

    id = str(data.get('room', ''))[:10]
    if action == 'create':
        while not res:
            id = str(random.randrange(10000, 100000))
            update(id, change)
    else:
        update(id, change)
    return res


def find(room, key):
    return next((i for i, p in enumerate(room['players']) if p['key'] == key), None)
