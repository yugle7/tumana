// node test.js — проверка правил
const fs = require('fs');
const vm = require('vm');
const test = require('node:test');
const {deepStrictEqual: equal, ok} = require('assert');

['game.js', 'decks.js', 'data.js'].forEach(q => vm.runInThisContext(fs.readFileSync(`${__dirname}/${q}`, 'utf8')));

let room;
let now;
let leader; // ключи игроков, они же имена
let others;
let secret; // карта ведущего
let cards;  // карты остальных

// Ход игрока. Комната проходит через JSON, как по пути на сервер и обратно
const call = (key, action, data = {}) => {
    act(room, key, action, data, now);
    room = JSON.parse(JSON.stringify(room));
    return get(key);
}
const get = key => room.players.find(q => q.key === key);
const enter = (key, color = 0) => call(key, 'join', {name: key, color});
const begin = (keys = 'abcd', settings = {}, count = 40) => {
    now = 1000;
    room = newRoom('12345', count);
    [...keys].forEach(enter);
    call('a', 'start', {deck: deck(count), limit: 30, think: 120, time: 60, size: 6, ...settings});
    leader = keys[room.leader];
    others = [...keys].filter(q => q !== leader);
}
const toClue = (key = leader, clue = 'туман', note = '') => call(key, 'clue', {card: get(key).hand[0], clue, note});
const toVote = () => {
    secret = get(leader).hand[0];
    toClue(leader, 'туман', 'потому что');
    cards = Object.fromEntries(others.map(q => [q, get(q).hand[0]]));
    others.forEach(q => call(q, 'play', {card: cards[q]}));
}
const voteAll = () => others.forEach(q => call(q, 'vote', {card: secret}));
const wait = seconds => {
    now += seconds;
    call('a');
}
const gains = () => Object.fromEntries(room.players.map(q => [q.key, q.gain]));
const allCards = () => [...room.deck, ...room.discard, ...room.players.flatMap(q => [...q.hand, q.card])].filter(Boolean).sort((a, b) => a - b);
const deck = n => [...Array(n)].map((_, i) => i + 1);

test('угадали не все', () => {
    begin();
    toVote();
    const [x, y, z] = others;
    call(x, 'vote', {card: secret});
    call(y, 'vote', {card: cards[x]});
    call(z, 'vote', {card: cards[x]});
    equal(gains(), {[leader]: 3, [x]: 5, [y]: 0, [z]: 0});
});

test('угадали все', () => {
    begin();
    toVote();
    voteAll();
    equal(room.players.map(q => q.gain), room.players.map(q => q.key === leader ? 0 : 2));
});

test('никто не угадал', () => {
    begin();
    toVote();
    const [x, y, z] = others;
    call(x, 'vote', {card: cards[y]});
    call(y, 'vote', {card: cards[x]});
    call(z, 'vote', {card: cards[x]});
    equal(gains(), {[leader]: 0, [x]: 4, [y]: 3, [z]: 2});
});

test('не успел проголосовать — не угадал', () => {
    begin();
    toVote();
    const [x, y, z] = others;
    call(x, 'vote', {card: secret});
    call(y, 'vote', {card: secret});
    wait(60);
    equal(gains(), {[leader]: 3, [x]: 3, [y]: 3, [z]: 0});

    begin();
    toVote();
    call(others[0], 'vote', {card: cards[others[1]]});
    wait(60);
    equal(gains(), {[leader]: 0, [others[0]]: 2, [others[1]]: 1, [others[2]]: 0});
});

test('никто не выбрал — ещё столько же времени, выбрал хотя бы один — игра идёт дальше', () => {
    begin();
    toClue();
    const [x] = others;
    for (const [phase, following] of [['play', 'vote'], ['vote', 'score']]) {
        for (let i = 0; i < 3; i++) {
            wait(61);
            equal([room.phase, room.deadline - now], [phase, 60]);
        }
        call(x, phase, {card: phase === 'play' ? get(x).hand[0] : room.table.find(q => q !== get(x).card)});
        equal(room.phase, phase);
        wait(60);
        equal(room.phase, following);
    }
    equal(room.players.filter(q => q.vote).length, 1);
});

test('кто не успел, за того карту выбирает случай', () => {
    begin();
    toClue();
    call(others[0], 'play', {card: get(others[0]).hand[0]});
    wait(61);
    equal([room.phase, room.table.length], ['vote', 4]);
});

test('ведущий не успел — ход переходит дальше', () => {
    begin();
    wait(120);
    ok(room.players[room.leader].key !== leader);
});

test('объяснение правит только ведущий и только в своём раунде', () => {
    begin();
    toVote();
    voteAll();
    call(others[0], 'note', {note: 'не ведущий'});
    equal(room.note, 'потому что');
    call(leader, 'note', {note: ' поправил '});
    equal(room.note, 'поправил');
    wait(SCORE_TIME);
    equal([room.phase, room.note], ['clue', '']);
    [...'abcd'].forEach(q => call(q, 'note', {note: 'ещё не загадал'}));
    equal(room.note, '');
});

test('следующий раунд начинается, когда все посмотрели итоги', () => {
    begin();
    toVote();
    voteAll();
    others.forEach(q => call(q, 'ready'));
    equal([room.phase, room.round], ['score', 1]);
    call(leader, 'ready');
    equal([room.phase, room.round, room.players.some(q => q.ready)], ['clue', 2, false]);
});

test('опоздавшие ходы ничего не меняют', () => {
    begin();
    const [x] = others;
    const {hand} = get(x);
    call(x, 'play', {card: hand[0]});
    call(x, 'start');
    call(x, 'again');
    call(x, 'finish');
    call(x, 'ready');
    equal([room.phase, room.round, get(x).hand, get(x).ready], ['clue', 1, hand, false]);
    toVote();
    call(x, 'play', {card: get(x).hand[0]});
    call(x, 'vote', {card: get(x).hand[0]});
    equal([get(x).card, get(x).vote], [cards[x], null]);
});

test('вышел и вернулся', () => {
    begin();
    call(leader, 'leave');
    equal([room.phase, room.players[room.leader].gone], ['clue', false]);
    call(leader, 'join', {name: 'снова', color: 0});
    equal([room.players.length, get(leader).name, get(leader).gone], [4, 'снова', false]);
});

test('пауза, пока игроков меньше трёх', () => {
    begin('abc');
    now += 100;
    const [x, y] = others;
    call(x, 'leave');
    wait(5000);
    equal([room.phase, room.paused, room.deadline], ['clue', 20, null]);
    enter(x);
    equal([room.paused, room.deadline - now], [null, 20]);
    call(y, 'leave');
    call(x, 'finish');
    equal(room.phase, 'end');
});

test('создатель ставит игру на паузу и продолжает, а входы и выходы её не снимают', () => {
    begin();
    now += 100;
    call('a', 'pause', {stopped: true});
    equal([room.phase, room.paused, room.deadline], ['clue', 20, null]);
    now += 1000;
    call('b', 'leave');
    enter('b');
    equal([room.phase, room.paused], ['clue', 20]);
    call('a', 'pause', {stopped: false});
    equal([room.phase, room.paused, room.deadline - now], ['clue', null, 20]);
    call('a', 'pause', {stopped: true});
    call('a', 'finish');
    equal([room.phase, room.paused], ['end', null]);
});

test('загаданное на паузе уйдёт на стол, когда игра продолжится', () => {
    begin('abc');
    call(others[0], 'leave');
    toClue();
    equal(room.phase, 'clue');
    enter(others[0]);
    equal(room.phase, 'play');
});

test('ведущий вышел на паузе, вместо него пришёл новый игрок', () => {
    begin('abc');
    call(leader, 'leave');
    enter('n');
    equal([room.paused, room.round, get('n').hand.length, room.players[room.leader].gone], [null, 2, 6, false]);
});

test('карта ушла на стол — взамен сразу новая, передумал — прежняя возвращается', () => {
    begin();
    const [x] = others;
    let {hand} = get(leader);
    let player = toClue();
    equal([room.phase, player.card, player.hand.slice(0, 5), player.hand.length], ['play', hand[0], hand.slice(1), 6]);
    equal(call(leader, 'clue', {card: player.hand[5], clue: 'на потом'}).plan.card, player.hand[5]);
    equal(room.phase, 'play');

    hand = get(x).hand;
    player = call(x, 'play', {card: hand[0]});
    equal([player.card, player.hand.slice(0, 5), player.hand.length], [hand[0], hand.slice(1), 6]);
    const drawn = player.hand[5];
    player = call(x, 'play', {card: hand[1]});
    equal([player.card, player.hand], [hand[1], [...hand.slice(2), drawn, hand[0]]]);
    wait(60);
    equal([room.phase, room.players.map(q => q.hand.length)], ['vote', [6, 6, 6, 6]]);
});

test('раунд прервался — загаданная карта возвращается в колоду', () => {
    begin('abc');
    toClue();
    call(others[0], 'leave');
    enter('n');
    equal(room.round, 2);
    equal(allCards(), deck(40));
});

test('у ведущего своё время, у остальных своё', () => {
    begin('abcd', {think: 45, time: 20});
    equal(room.deadline - now, 45);
    toClue();
    equal(room.deadline - now, 20);
    call(others[0], 'play', {card: get(others[0]).hand[0]});
    wait(20);
    equal([room.phase, room.deadline - now], ['vote', 20]);
});

test('карт в руке — сколько задано, но не больше, чем хватит на всех', () => {
    begin('abcd', {size: 4});
    equal(room.players.map(q => q.hand.length), [4, 4, 4, 4]);
    begin('abcd', {size: 10});
    equal(room.players.map(q => q.hand.length), [9, 9, 9, 9]);
    equal(enter('e'), undefined);
});

test('загадано заранее: карта ждёт очереди игрока, её можно сменить или отменить', () => {
    begin();
    const x = 'abcd'[(room.leader + 1) % 4];
    const [, first, second, third] = get(x).hand;
    equal(call(x, 'clue', {card: first, clue: 'раз'}).plan.card, first);
    equal(room.phase, 'clue');
    equal(call(x, 'clue', {card: first, clue: ' '}).plan, null);
    call(x, 'clue', {card: second, clue: 'два'});
    toVote();
    call(x, 'clue', {card: third, clue: 'три', note: 'почему'});
    voteAll();
    wait(SCORE_TIME);
    equal([room.phase, room.clue, room.note, room.deadline - now], ['play', 'три', 'почему', 60]);
    equal([room.players[room.leader].key, get(x).card, get(x).plan], [x, third, null]);
});

test('загаданную заранее карту подложили — на своём ходу игрок выбирает заново', () => {
    begin();
    const x = 'abcd'[(room.leader + 1) % 4];
    toClue(x);
    toVote();
    voteAll();
    wait(SCORE_TIME);
    equal([room.phase, room.players[room.leader].key, get(x).plan], ['clue', x, null]);
});

test('вышедший остаётся в итогах, но не в следующей игре', () => {
    begin('abc');
    call('b', 'leave');
    call('a', 'finish');
    call('c', 'leave');
    equal(room.players.length, 3);
    call('a', 'again');
    equal([room.phase, room.players.length], ['lobby', 1]);
});

test('опоздавший вступает со следующего раунда', () => {
    begin();
    toVote();
    equal([enter('n').wait, get('n').hand], [true, []]);
    voteAll();
    equal(room.phase, 'score');
    wait(SCORE_TIME);
    equal([get('n').wait, get('n').hand.length], [false, 6]);
});

test('цвет занят — достаётся следующий свободный, а свой остаётся за вышедшим', () => {
    begin('abcd', {}, 84);
    const {color} = get('b');
    call('b', 'leave');
    equal([enter('n', color).color, enter('b', color).color], [4, color]);
    equal(enter('m', 11).color, 11);
    equal(enter('k', 11).color, 5);
    equal(enter('b', 8).color, 8);
});

test('до начала можно пересесть, а во время игры — нет', () => {
    begin('ab');
    equal([call('a', 'color', {color: 7}).color, call('b', 'color', {color: 7}).color], [7, 8]);
    begin();
    equal(call('a', 'color', {color: 7}).color, 0);
});

test('создатель убирает игрока', () => {
    begin('ab');
    equal(room.phase, 'lobby');
    call('a', 'kick', {target: 'b'});
    equal([room.players.length, getHost(room).key], [1, 'a']);
    equal([...'cd'].map(q => enter(q).color), [1, 2]);
    call('a', 'kick', {target: 'c'});
    equal([get('d').color, enter('e').color], [2, 1]); // освободился только его цвет
    begin();
    call('a', 'kick', {target: 'b'});
    equal(room.players.map(q => q.key).join(''), 'acd');
    call('a', 'leave');
    equal(getHost(room).key, 'c');
});

test('удалили посреди раунда: ведущий прежний, карты в сбросе, голоса за его карту сняты', () => {
    begin('abcde');
    toVote();
    const [x, y, z] = others;
    call(y, 'vote', {card: cards[x]});
    call(z, 'vote', {card: secret});
    call('a', 'kick', {target: x});
    equal([room.phase, room.players[room.leader].key, get(x)], ['vote', leader, undefined]);
    equal([room.table.length, room.table.includes(cards[x]), get(y).vote, get(z).vote], [4, false, null, secret]);
    equal(allCards(), deck(40));
});

test('удалили ведущего — начинается следующий раунд, загадывает следующий по кругу', () => {
    begin('abcde');
    toVote();
    const next = 'abcdeabcde'['abcde'.indexOf(leader) + 1];
    call('a', 'kick', {target: leader});
    equal([room.phase, room.round, room.players.length, room.players[room.leader].key], ['clue', 2, 4, next]);
    equal([room.table, allCards()], [[], deck(40)]);
});

test('удалили ведущего, и осталось двое — пауза перед следующим раундом', () => {
    begin('abc');
    toVote();
    call('a', 'kick', {target: leader});
    equal([room.phase, room.round, room.paused, room.deadline], ['clue', 2, 120, null]);
    enter('n');
    equal([room.phase, room.paused, room.players.length], ['clue', null, 3]);
});

test('удалили в итогах игры — в списке его больше нет', () => {
    begin('abcd', {limit: 1});
    toVote();
    voteAll();
    [...'abcd'].forEach(q => call(q, 'ready'));
    call('a', 'kick', {target: 'b'});
    equal([room.phase, room.players.map(q => q.key).join('')], ['end', 'acd']);
});

test('раздаются карты выбранной колоды', () => {
    const {cards} = decks.at(-1);
    begin('abcd', {deck: cards});
    equal([room.cards, allCards()], [cards.length, cards]);
});

test('из нескольких колод в игру попадает не больше двухсот карт без повторов', () => {
    begin('abcd', {}, 700);
    equal([room.cards, new Set(allCards()).size], [200, 200]);
});

test('в каждой колоде карт на десятерых, они не повторяются и есть в cards/', () => {
    decks.forEach(({id, cards}) => {
        ok(cards.length >= 70 && new Set(cards).size === cards.length, id);
        cards.forEach(q => ok(fs.existsSync(`${__dirname}/cards/${q}.jpg`), `${id}: ${q}`));
    });
});

test('у каждой карты есть маленькая копия', () => {
    decks.forEach(({cards}) => cards.forEach(q => ok(fs.existsSync(`${__dirname}/cards/small/${q}.jpg`), q)));
});

test('все карты задачек есть в cards/', () => {
    puzzles.forEach(q => q.cards.forEach(n => ok(fs.existsSync(`${__dirname}/cards/${n}.jpg`), n)));
});

test('больше двенадцати не войдёт', () => {
    begin('ab', {}, 84);
    [...'cdefghijkl'].forEach(enter);
    equal(room.players.length, 12);
    equal(enter('m'), undefined);
});

test('партии до конца, колода впритык: карты не теряются и не двоятся, в руках их всегда поровну', () => {
    const random = list => list[Math.floor(Math.random() * list.length)];
    for (let i = 0; i < 200; i++) {
        const keys = [...'abcdef'].slice(0, 3 + i % 4);
        const size = keys.length + 1;
        const count = keys.length * (size + 1);
        begin(keys.join(''), {size}, count);
        for (let step = 0; step < 5000 && room.phase !== 'end'; step++) {
            equal(allCards(), deck(count));
            ok(room.players.every(q => q.hand.length === size));
            const key = random(keys);
            const {phase, table} = room;
            const {hand, card} = get(key);
            now += random([0, 1, 20]);
            if (room.paused) enter(random(keys));
            else if (Math.random() < 0.05) random([enter, q => call(q, 'leave')])(key);
            else if (phase === 'score') call(key, 'ready');
            else if (phase !== 'vote') call(key, phase, {card: random(hand), clue: 'туман'});
            else if (key !== room.players[room.leader].key) call(key, 'vote', {card: random(table.filter(q => q !== card))});
        }
        equal(room.phase, 'end');
        ok(room.players.some(q => q.score >= 30));
    }
});
