"""Обмен комнатами. Правил сервер не знает: ходы делают сами телефоны (game.js).

Запрос: {id, v, room} — код комнаты, версия, которую телефон уже знает, и, если сделан ход, комната после него.
Ход принимается, только если за это время никто не успел сходить. Иначе в ответе придёт свежая комната.

update(id, change) — хранилище: в одной транзакции читает комнату (или None), передаёт её в change
и сохраняет то, что change вернула (None — не сохранять).
"""
import time


def main(data, update):
    res = {}

    def change(room):
        res.clear()  # транзакция могла повториться
        if data['v'] == (room['v'] if room else 0):
            return data.get('room')
        res['room'] = room

    update(data['id'], change)
    return {**res, 'now': time.time()}
