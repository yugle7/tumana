"""Правила игры. Комната — обычный словарь, который целиком хранится в JSON.

Фазы: lobby → clue (ведущий загадывает) → play (остальные подкладывают) → vote (угадывают) → score → clue … → end.
Время проверяется при каждом запросе (tick): отдельного таймера на сервере нет.
"""
import random

MIN_PLAYERS = 3
MAX_PLAYERS = 10
SCORE_TIME = 40
SETTINGS = {  # что и в каких пределах задаёт создатель комнаты
    'limit': (5, 100),  # до скольки очков играем
    'think': (30, 600),  # секунд ведущему на ассоциацию
    'time': (15, 300),  # секунд остальным, чтобы подложить карту, и столько же, чтобы угадать
    'size': (3, 10),  # карт в руке
}
CHOICE = {'play': 'card', 'vote': 'vote'}  # что выбирают все, кроме ведущего


def new_room(id, cards):
    return {
        'id': id, 'v': 0, 'phase': 'lobby', 'cards': cards, 'limit': 30, 'think': 180, 'time': 60, 'size': 6,
        'players': [], 'leader': 0, 'round': 0, 'clue': '', 'note': '', 'table': [], 'deck': [], 'discard': [], 'deadline': None,
        'paused': None,  # сколько секунд оставалось, когда игроков стало меньше трёх
    }


def capacity(room):
    return min(MAX_PLAYERS, (room['cards'] - 1) // room['size'])  # одна запасная: её возьмёт ведущий


def active(room):
    return [p for p in room['players'] if not p['gone']]


def playing(room):
    """Участники раунда: без вышедших и без опоздавших, которые ждут следующего."""
    return [p for p in active(room) if not p['wait']]


def guessers(room):
    leader = room['players'][room['leader']]
    return [p for p in playing(room) if p is not leader]


def host(room):
    return next((i for i, p in enumerate(room['players']) if not p['gone']), 0)


# Вход и выход

def join(room, key, name, now):
    """Возвращает код ошибки или None. Повторный вход с тем же ключом возвращает игрока на место.
    Опоздавший получает карты со следующего раунда."""
    player = next((p for p in room['players'] if p['key'] == key), None)
    if player:
        player.update(name=name, gone=False)
    elif len(room['players']) >= capacity(room):
        return 'full'
    else:
        room['players'].append({
            'key': key, 'name': name, 'gone': False, 'score': 0, 'gain': 0,
            'hand': [], 'card': None, 'vote': None, 'plan': None, 'ready': False, 'wait': room['phase'] not in ('lobby', 'end'),
        })
    regroup(room, now)


def leave(room, i, now):
    if room['phase'] == 'lobby':
        room['players'].pop(i)
        return
    room['players'][i]['gone'] = True
    regroup(room, now)


def regroup(room, now):
    """Состав изменился посреди игры: пауза, новый раунд или продолжение текущего."""
    if room['phase'] in ('lobby', 'end'):
        return
    if len(active(room)) < MIN_PLAYERS:
        if room['paused'] is None:
            room.update(paused=max(0, room['deadline'] - now), deadline=None)
    elif len(playing(room)) < MIN_PLAYERS or room['phase'] == 'clue' and room['players'][room['leader']]['gone']:
        next_round(room, now)
    else:
        if room['paused'] is not None:
            room.update(paused=None, deadline=now + room['paused'])
        check_done(room, now)


# Ход игры

def draw(room, player):
    """Карта из колоды. Колода кончилась — перемешивается сброс."""
    if not room['deck']:
        room['deck'] = random.sample(room['discard'], len(room['discard']))
        room['discard'] = []
    player['hand'].append(room['deck'].pop())


def start(room, now):
    if not MIN_PLAYERS <= len(room['players']) <= capacity(room):
        return
    room['deck'] = random.sample(range(1, room['cards'] + 1), room['cards'])
    room['discard'] = []
    room['round'] = 0
    room['leader'] = random.randrange(len(room['players']))
    for p in room['players']:
        p.update(score=0, hand=[])
    next_round(room, now)


def next_round(room, now):
    players = room['players']
    if room['round'] and max(p['score'] for p in players) >= room['limit']:
        return finish(room)

    room['discard'] += room['table']
    for p in players:
        p.update(card=None, vote=None, gain=0, ready=False, wait=False)
        if p['plan'] and p['plan']['card'] not in p['hand']:
            p['plan'] = None  # загаданную заранее карту уже подложили
        while len(p['hand']) < room['size']:
            draw(room, p)

    leader = (room['leader'] + 1) % len(players)
    while players[leader]['gone']:
        leader = (leader + 1) % len(players)
    room.update(phase='clue', leader=leader, clue='', note='', table=[], round=room['round'] + 1,
                deadline=now + room['think'], paused=None)
    check_done(room, now)


def start_vote(room, now):
    """Кто не успел, за того карту выбирает случай."""
    for p in guessers(room):
        if p['card'] is None:
            p['card'] = random.choice(p['hand'])
    for p in room['players']:
        p['hand'] = [c for c in p['hand'] if c != p['card']]
    table = [p['card'] for p in room['players'] if p['card'] is not None]
    random.shuffle(table)
    room.update(phase='vote', table=table, deadline=now + room['time'])


def count_score(room, now):
    """Угадали все или никто: ведущему 0, остальным по 2. Иначе ведущему и угадавшим по 3.
    Каждому, кроме ведущего, +1 за голос за его карту. Кто не голосовал, в подсчёте угадавших не участвует."""
    players = room['players']
    leader = players[room['leader']]
    voters = [p for p in players if p['vote'] is not None]
    right = [p for p in voters if p['vote'] == leader['card']]

    if 0 < len(right) < len(voters):
        for p in [leader] + right:
            p['gain'] += 3
    else:
        for p in voters:
            p['gain'] += 2
    for p in players:
        if p is not leader and p['card'] is not None:
            p['gain'] += sum(q['vote'] == p['card'] for q in voters)
        p['score'] += p['gain']
    room.update(phase='score', deadline=now + SCORE_TIME)


def finish(room):
    room.update(phase='end', deadline=None, paused=None)


def to_lobby(room):
    room.update(phase='lobby', table=[], players=[p for p in room['players'] if not p['gone']])


def check_done(room, now):
    """Ведущий загадал или все сделали ход — следующая фаза, не дожидаясь конца времени."""
    phase = room['phase']
    if phase == 'clue':
        leader = room['players'][room['leader']]
        plan = leader['plan']
        if plan:
            leader.update(card=plan['card'], plan=None)
            leader['hand'].remove(plan['card'])
            draw(room, leader)  # новая карта сразу: можно придумывать дальше, пока остальные думают
            room.update(phase='play', table=[plan['card']], clue=plan['clue'], note=plan['note'],
                        deadline=now + room['time'])
    elif phase == 'play' and all(p['card'] is not None for p in guessers(room)):
        start_vote(room, now)
    elif phase == 'vote' and all(p['vote'] is not None for p in guessers(room)):
        count_score(room, now)
    elif phase == 'score' and all(p['ready'] for p in active(room)):
        next_round(room, now)


def tick(room, now):
    if not room['deadline'] or now < room['deadline']:
        return
    phase = room['phase']
    if phase in CHOICE and all(p[CHOICE[phase]] is None for p in guessers(room)):
        room['deadline'] = now + room['time']  # никто не успел выбрать: ещё столько же времени
    else:
        {'clue': next_round, 'play': start_vote, 'vote': count_score, 'score': next_round}[phase](room, now)


def act(room, i, action, data, now):
    """Действие игрока. Опоздавшее или невозможное действие молча пропускается: игрок увидит новое состояние."""
    phase = room['phase']
    player = room['players'][i]
    card = data.get('card')

    if action == 'leave':
        leave(room, i, now)
    elif action == 'kick' and i == host(room):
        target = data['player']
        if target != i and target < len(room['players']) and room['players'][target]['name'] == data['target']:
            leave(room, target, now)
    elif action == 'clue' and card in player['hand']:
        # Загадать можно и заранее: карта уйдёт на стол, как только игрок станет ведущим. Пустая ассоциация — передумал
        clue, note = (str(data.get(k, '')).strip() for k in ('clue', 'note'))
        player['plan'] = {'card': card, 'clue': clue[:100], 'note': note[:300]} if clue else None
        if room['paused'] is None:
            check_done(room, now)
    elif action == 'note' and i == room['leader'] and player['card'] is not None:
        room['note'] = str(data.get('note', '')).strip()[:300]  # ведущий поправил объяснение, пока остальные думают
    elif room['paused'] is not None:
        if action == 'finish':
            finish(room)
    elif action == 'set' and phase == 'lobby' and i == host(room):
        for k, (low, high) in SETTINGS.items():
            room[k] = max(low, min(high, int(data[k])))
        room['size'] = min(room['size'], (room['cards'] - 1) // len(room['players']))  # чтобы карт хватило всем
    elif action == 'start' and phase == 'lobby' and i == host(room):
        start(room, now)
    elif action == 'play' and phase == 'play' and i != room['leader'] and card in player['hand']:
        player['card'] = card
        check_done(room, now)
    elif action == 'vote' and phase == 'vote' and i != room['leader'] and not player['wait'] \
            and card in room['table'] and card != player['card']:
        player['vote'] = card
        check_done(room, now)
    elif action == 'ready' and phase == 'score':
        player['ready'] = True
        check_done(room, now)
    elif action == 'again' and phase == 'end':
        to_lobby(room)


def view(room, i, now):
    """Что видит игрок i: без чужих рук, а до подсчёта — и без чужих карт, голосов и объяснения ведущего."""
    phase = room['phase']
    me = room['players'][i]
    opened = phase == 'score'
    done = CHOICE.get(phase)

    def player(p):
        res = {k: p[k] for k in ('name', 'score', 'gone', 'wait')}
        res['done'] = p[done] is not None if done else phase == 'score' and p['ready']
        if opened:
            res.update({k: p[k] for k in ('card', 'vote', 'gain')})
        return res

    return {
        **{k: room[k] for k in ('id', 'v', 'phase', *SETTINGS, 'leader', 'round', 'clue')},
        'me': i, 'host': host(room), 'paused': room['paused'] is not None, 'min': MIN_PLAYERS,
        'players': [player(p) for p in room['players']],
        'note': room['note'] if opened else '',
        'plan': me['plan'] and me['plan']['card'], 'hand': me['hand'], 'card': me['card'], 'vote': me['vote'],
        'table': room['table'] if phase in ('vote', 'score') else [],
        'left': max(0, round(room['deadline'] - now, 1)) if room['deadline'] else None,
    }
