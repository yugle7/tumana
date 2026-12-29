"""python3 server/test.py"""
import json
import random
import unittest

import api
import game


class Test(unittest.TestCase):
    def setUp(self):
        self.rooms = {}
        self.now = 1000
        self.id = self.call('a', 'create', name='a', cards=40)['id']

    def update(self, id, change):
        room = change(json.loads(self.rooms[id]) if id in self.rooms else None)
        if room:
            self.rooms[id] = json.dumps(room)

    def call(self, key, action='state', **data):
        data = {'room': getattr(self, 'id', ''), **data}
        return api.main({'action': action, 'key': key, **data}, self.update, self.now)

    def set(self, key, **data):
        return self.call(key, 'set', **{'limit': 30, 'think': 120, 'time': 60, 'size': 6, **data})

    @property
    def room(self):
        return json.loads(self.rooms[self.id])

    def begin(self, keys='abcd'):
        for k in keys[1:]:
            self.call(k, 'join', name=k)
        self.call('a', 'start')
        self.leader = keys[self.room['leader']]
        self.others = [k for k in keys if k != self.leader]

    def to_vote(self):
        self.secret = self.call(self.leader)['hand'][0]
        self.call(self.leader, 'clue', card=self.secret, clue='туман', note='потому что')
        self.cards = {k: self.call(k)['hand'][0] for k in self.others}
        for k in self.others:
            self.call(k, 'play', card=self.cards[k])

    def gains(self):
        return {p['key']: p['gain'] for p in self.room['players']}

    def test_some_right(self):
        self.begin()
        self.to_vote()
        x, y, z = self.others
        self.call(x, 'vote', card=self.secret)
        self.call(y, 'vote', card=self.cards[x])
        self.call(z, 'vote', card=self.cards[x])
        self.assertEqual(self.gains(), {self.leader: 3, x: 5, y: 0, z: 0})

    def test_all_right(self):
        self.begin()
        self.to_vote()
        for k in self.others:
            self.call(k, 'vote', card=self.secret)
        self.assertEqual(self.gains(), {self.leader: 0, **{k: 2 for k in self.others}})

    def test_nobody_right(self):
        self.begin()
        self.to_vote()
        x, y, z = self.others
        self.call(x, 'vote', card=self.cards[y])
        self.call(y, 'vote', card=self.cards[x])
        self.call(z, 'vote', card=self.cards[x])
        self.assertEqual(self.gains(), {self.leader: 0, x: 4, y: 3, z: 2})

    def test_extra_time(self):
        """Никто не выбрал — времени даётся ещё столько же, выбрал хотя бы один — игра идёт дальше."""
        self.begin()
        self.call(self.leader, 'clue', card=self.call(self.leader)['hand'][0], clue='туман')
        x = self.others[0]
        for phase, following in ('play', 'vote'), ('vote', 'score'):
            for _ in range(3):
                self.now += 61
                v = self.call(x)
                self.assertEqual((v['phase'], v['left']), (phase, 60))
            v = self.call(x)
            card = next(c for c in v['table'] or v['hand'] if c != v['card'])
            self.call(x, phase, card=card)
            self.assertEqual(self.room['phase'], phase)
            self.now += 60
            self.assertEqual(self.call(x)['phase'], following)
        self.assertEqual(sum(p['vote'] is not None for p in self.room['players']), 1)

    def test_note(self):
        """Объяснение ведущего видно только в итогах раунда."""
        self.begin()
        self.to_vote()
        self.assertEqual({self.call(k)['note'] for k in 'abcd'}, {''})
        for k in self.others:
            self.call(k, 'vote', card=self.secret)
        self.assertEqual({self.call(k)['note'] for k in 'abcd'}, {'потому что'})
        self.call(self.others[0], 'note', note='не ведущий')
        self.assertEqual(self.room['note'], 'потому что')
        self.call(self.leader, 'note', note=' поправил ')
        self.assertEqual({self.call(k)['note'] for k in 'abcd'}, {'поправил'})
        self.now += game.SCORE_TIME
        self.assertEqual((self.call('a')['phase'], self.room['note']), ('clue', ''))
        for k in 'abcd':
            self.call(k, 'note', note='ещё не загадал')
        self.assertEqual(self.room['note'], '')

    def test_wrong_moves(self):
        self.begin()
        x = self.others[0]
        self.call(x, 'clue', card=self.call(x)['hand'][0], clue='не ведущий')
        self.assertEqual(self.room['phase'], 'clue')
        self.to_vote()
        self.call(x, 'vote', card=self.cards[x])
        self.call(self.leader, 'vote', card=self.cards[x])
        self.assertTrue(all(p['vote'] is None for p in self.room['players']))

    def test_secrets(self):
        self.begin()
        self.to_vote()
        for k in self.others:
            v = self.call(k)
            self.assertEqual(v['card'], self.cards[k])
            self.assertNotIn('key', json.dumps(v))
            self.assertTrue(all('card' not in p for p in v['players']))

    def test_late_players(self):
        self.begin()
        self.call(self.leader, 'clue', card=self.call(self.leader)['hand'][0], clue='туман')
        self.call(self.others[0], 'play', card=self.call(self.others[0])['hand'][0])
        self.now += 61
        v = self.call('a')
        self.assertEqual((v['phase'], len(v['table'])), ('vote', 4))

    def test_lost_leader(self):
        self.begin()
        self.now += 120
        self.assertNotEqual(self.call('a')['leader'], 'abcd'.index(self.leader))

    def test_leave_and_return(self):
        self.begin()
        self.call(self.leader, 'leave')
        self.assertEqual(self.room['phase'], 'clue')
        self.assertFalse(self.room['players'][self.room['leader']]['gone'])
        self.call(self.leader, 'join', name='снова')
        self.assertEqual(len(self.room['players']), 4)

    def test_pause(self):
        self.begin('abc')
        self.now += 100
        x, y = self.others
        self.call(x, 'leave')
        self.now += 5000
        v = self.call(self.leader)
        self.assertEqual((v['phase'], v['paused'], v['left']), ('clue', True, None))
        v = self.call(x, 'join', name='x')
        self.assertEqual((v['paused'], v['left']), (False, 120 - 100))
        self.call(y, 'leave')
        self.assertEqual(self.call(x, 'finish')['phase'], 'end')

    def test_pause_clue(self):
        """Загаданное на паузе уйдёт на стол, когда игра продолжится."""
        self.begin('abc')
        self.call(self.others[0], 'leave')
        self.call(self.leader, 'clue', card=self.call(self.leader)['hand'][0], clue='туман')
        self.assertEqual(self.room['phase'], 'clue')
        self.assertEqual(self.call(self.others[0], 'join', name='x')['phase'], 'play')

    def test_leader_draws(self):
        """Загаданная карта ушла на стол — ведущий сразу получает новую и может загадать её на будущее."""
        self.begin()
        hand = self.call(self.leader)['hand']
        v = self.call(self.leader, 'clue', card=hand[0], clue='туман')
        self.assertEqual((v['phase'], v['card'], v['hand'][:5], len(v['hand'])), ('play', hand[0], hand[1:], 6))
        self.assertEqual(self.call(self.leader, 'clue', card=v['hand'][5], clue='на потом')['plan'], v['hand'][5])
        self.assertEqual(self.room['phase'], 'play')
        self.assertEqual(len(self.call(self.others[0], 'play', card=self.call(self.others[0])['hand'][0])['hand']), 6)

    def test_broken_round(self):
        """Раунд прервался: загаданная карта возвращается в колоду."""
        self.begin('abc')
        self.call(self.leader, 'clue', card=self.call(self.leader)['hand'][0], clue='туман')
        self.call(self.others[0], 'leave')
        self.assertEqual(self.call('n', 'join', name='n')['round'], 2)
        cards = self.room['deck'] + self.room['discard'] + sum((p['hand'] for p in self.room['players']), [])
        self.assertEqual(sorted(cards), list(range(1, 41)))

    def test_times(self):
        """У ведущего своё время, у остальных своё: и подложить, и угадать."""
        self.assertEqual(self.set('a', think=1)['think'], 30)
        self.set('a', think=45, time=20)
        self.begin()
        self.assertEqual(self.call('a')['left'], 45)
        self.assertEqual(self.call(self.leader, 'clue', card=self.call(self.leader)['hand'][0], clue='туман')['left'], 20)
        self.call(self.others[0], 'play', card=self.call(self.others[0])['hand'][0])
        self.now += 20
        v = self.call('a')
        self.assertEqual((v['phase'], v['left']), ('vote', 20))

    def test_size(self):
        """Карт в руке — сколько задал создатель, но не больше, чем хватит на всех."""
        self.call('b', 'join', name='b')
        self.assertEqual(self.set('b', size=4)['size'], 6)
        self.assertEqual(self.set('a', size=1)['size'], 3)
        self.assertEqual(self.set('a', size=99)['size'], 10)
        self.call('c', 'join', name='c')
        self.assertEqual(self.call('d', 'join', name='d')['error'], 'full')
        self.set('a', size=4)
        self.call('d', 'join', name='d')
        self.assertEqual(self.set('a', size=10)['size'], 9)
        self.call('a', 'start')
        self.assertTrue(all(len(p['hand']) == 9 for p in self.room['players']))

    def test_plan(self):
        """Загадано заранее: карта ждёт очереди игрока, её можно сменить или отменить, другие о ней не знают."""
        self.begin()
        x = 'abcd'[(self.room['leader'] + 1) % 4]
        first, second, third = self.call(x)['hand'][1:4]
        self.assertEqual(self.call(x, 'clue', card=first, clue='раз')['plan'], first)
        self.assertEqual(self.room['phase'], 'clue')
        self.assertIsNone(self.call(x, 'clue', card=first, clue=' ')['plan'])
        self.call(x, 'clue', card=second, clue='два')
        self.assertIsNone(self.call(self.leader)['plan'])
        self.to_vote()
        self.call(x, 'clue', card=third, clue='три', note='почему')
        for k in self.others:
            self.call(k, 'vote', card=self.secret)
        self.now += game.SCORE_TIME
        v = self.call(x)
        self.assertEqual((v['phase'], v['clue'], v['card'], v['plan'], v['left']), ('play', 'три', third, None, 60))
        self.assertEqual(v['leader'], v['me'])

    def test_plan_played(self):
        """Загаданную заранее карту подложили: на своём ходу игрок выбирает заново."""
        self.begin()
        x = 'abcd'[(self.room['leader'] + 1) % 4]
        self.call(x, 'clue', card=self.call(x)['hand'][0], clue='раз')
        self.to_vote()
        for k in self.others:
            self.call(k, 'vote', card=self.secret)
        self.now += game.SCORE_TIME
        v = self.call(x)
        self.assertEqual((v['phase'], v['plan'], v['leader']), ('clue', None, v['me']))

    def test_pause_without_leader(self):
        """Ведущий вышел, вместо него пришёл новый игрок: начинается новый раунд."""
        self.begin('abc')
        self.call(self.leader, 'leave')
        v = self.call('n', 'join', name='n')
        self.assertEqual((v['paused'], v['round'], len(v['hand'])), (False, 2, 6))
        self.assertFalse(v['players'][v['leader']]['gone'])

    def test_leave_results(self):
        """Вышедший остаётся в итогах, но не в следующей игре."""
        self.begin('abc')
        self.call('b', 'leave')
        self.call('a', 'finish')
        self.call('c', 'leave')
        self.assertEqual(len(self.room['players']), 3)
        self.assertEqual(len(self.call('a', 'again')['players']), 1)

    def test_late_join(self):
        self.begin()
        self.to_vote()
        v = self.call('n', 'join', name='n')
        self.assertTrue(v['players'][v['me']]['wait'])
        self.call('n', 'vote', card=self.secret)
        self.assertIsNone(self.room['players'][4]['vote'])
        for k in self.others:
            self.call(k, 'vote', card=self.secret)
        self.assertEqual(self.room['phase'], 'score')
        self.now += game.SCORE_TIME
        self.assertEqual(len(self.call('n')['hand']), 6)

    def test_kick(self):
        for k in 'bcde':
            self.call(k, 'join', name=k)
        self.call('b', 'kick', player=2, target='c')
        self.assertEqual(len(self.room['players']), 5)
        self.call('a', 'kick', player=2, target='не тот')
        self.assertEqual(len(self.room['players']), 5)
        self.call('a', 'kick', player=4, target='e')
        self.assertEqual(self.call('e')['error'], 'out')
        self.call('a', 'start')
        self.call('a', 'kick', player=1, target='b')
        self.assertTrue(self.room['players'][1]['gone'])

    def test_errors(self):
        self.assertEqual(self.call('x', room='1')['error'], 'room')
        self.assertEqual(self.call('x')['error'], 'out')
        for k in 'bcdef':
            self.call(k, 'join', name=k)
        self.assertEqual(self.call('g', 'join', name='g')['error'], 'full')

    def test_random_games(self):
        """Партии до конца, колода впритык: карты не теряются и не двоятся, у всех их поровну, а у ведущего и после хода."""
        for n in range(3, 7):
            size = n + 1
            self.id = self.call('a', 'create', name='a', cards=n * 7 + 1)['id']
            self.set('a', size=size)
            keys = 'abcdef'[:n]
            self.begin(keys)
            for _ in range(5000):
                room = self.room
                if room['phase'] == 'end':
                    break
                cards = room['deck'] + room['discard'] + room['table'] + sum((p['hand'] for p in room['players']), [])
                if room['phase'] == 'play':
                    self.assertEqual(len(room['players'][room['leader']]['hand']), size)
                self.assertEqual(sorted(cards), list(range(1, n * 7 + 2)))
                if room['phase'] == 'clue':
                    self.assertTrue(all(len(p['hand']) == size for p in room['players']))
                k = random.choice(keys)
                if random.random() < .05:
                    self.call(k, random.choice(['leave', 'join']), name=k)
                    continue
                v = self.call(k)
                if v['paused']:
                    self.call(random.choice(keys), 'join', name='x')
                    continue
                cards = v['table'] if v['phase'] == 'vote' else v['hand']
                action = {'score': 'ready'}.get(v['phase'], v['phase'])
                self.call(k, action, card=random.choice(cards), clue='туман')
                self.now += random.choice([0, 1, 20])
            self.assertEqual(self.room['phase'], 'end')
            self.assertGreaterEqual(max(p['score'] for p in self.room['players']), 30)
            self.call(keys[self.room['players'].index(game.active(self.room)[0])], 'again')
            self.assertEqual(self.room['phase'], 'lobby')
            self.call(keys[0], 'clue', card=self.room['players'][0]['hand'][0], clue='игра уже кончилась')


if __name__ == '__main__':
    unittest.main()
