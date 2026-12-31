// Правила игры. Комната — обычный объект: ход в ней делает сам телефон, а сервер её только хранит.
//
// Фазы: lobby → clue (ведущий загадывает) → play (остальные подкладывают) → vote (угадывают) → score → clue … → end.
// Время — в секундах по часам сервера. Кто первым заметил, что оно вышло, тот и ведёт игру дальше (tick).

const MIN_PLAYERS = 3;
const MAX_PLAYERS = 12;
const MIN_SIZE = 3;
const MAX_DECK = 200; // больше за игру не понадобится, а комната останется лёгкой
const SCORE_TIME = 40;
const MOVES = {play: 'card', vote: 'vote', score: 'ready'}; // чем игрок отвечает в каждой фазе

// cards — сколько карт в колоде
const newRoom = (id, cards) => ({
    id, cards, v: 0, phase: 'lobby', size: MIN_SIZE, players: [], leader: 0, round: 0, clue: '', note: '',
    table: [], deck: [], discard: [], deadline: null,
    paused: null, // сколько секунд оставалось, когда игра встала: ушли игроки или остановил создатель
    stopped: false // остановил создатель
});

const shuffle = cards => cards.map(q => [Math.random(), q]).sort(([a], [b]) => a - b).map(q => q[1]);

const getPlayer = ({players}, key) => players.find(q => q.key === key);
const getLeader = ({players, leader}) => players[leader];
const getHost = ({players}) => players.find(q => !q.gone);
const getActive = ({players}) => players.filter(q => !q.gone);
// Участники раунда: без вышедших и без опоздавших, которые ждут следующего
const getPlaying = room => getActive(room).filter(q => !q.wait);
const getGuessers = room => getPlaying(room).filter(q => q !== getLeader(room));
const getCapacity = ({cards, size}) => Math.min(MAX_PLAYERS, Math.floor(cards / (size + 1))); // у каждого рука и карта на столе
// Сделал ли игрок то, чего от него ждут
const isDone = ({phase}, player) => !!player[MOVES[phase]];
// Кто ходит в этой фазе, сделав ход или ещё нет
const getAwaited = room => ({
    clue: [getLeader(room)], play: getGuessers(room), vote: getGuessers(room), score: getActive(room)
})[room.phase] || [];
const isAwaited = (room, player) => getAwaited(room).includes(player) && !isDone(room, player);

// Итог раунда: кто угадывал, кто из них угадал и много ли таких. Не успел проголосовать — не угадал
const getResult = room => {
    const leader = getLeader(room);
    const guessers = room.players.filter(q => q !== leader && (q.card || q.vote));
    const right = guessers.filter(q => q.vote === leader.card);
    const kind = !right.length ? 'none' : right.length === guessers.length ? 'all' : 'some';
    return {guessers, right, kind};
}

// Сколько игроков приняли его карту за карту ведущего
const countVotes = (room, player) =>
    player.card && player !== getLeader(room) ? room.players.filter(q => q.vote === player.card).length : 0;

// Вход и выход

// Цвета остальных игроков, вышедших тоже: они могут вернуться. Цветов столько же, сколько мест
const getTaken = ({players}, key) => players.filter(q => q.key !== key).map(q => q.color);
// Выбранный цвет, а если он занят — следующий свободный
const getFree = (taken, color) => [...Array(MAX_PLAYERS).keys()].map(i => (color + i) % MAX_PLAYERS).find(i => !taken.includes(i));

// Вышедший возвращается на своё место, опоздавший получает карты со следующего раунда
const join = (room, key, {name, color}, now) => {
    const player = getPlayer(room, key);
    const look = {name, color: getFree(getTaken(room, key), color)};
    if (player) Object.assign(player, look, {gone: false});
    else if (room.players.length < getCapacity(room)) room.players.push({
        key, ...look, gone: false, wait: !['lobby', 'end'].includes(room.phase), score: 0, gain: 0,
        hand: [], card: null, vote: null, plan: null, ready: false
    });
    regroup(room, now);
}

const leave = (room, player, now) => {
    if (room.phase === 'lobby') room.players = room.players.filter(q => q !== player);
    player.gone = true;
    regroup(room, now);
}

// Удалённый исчезает совсем: карты в сброс, со стола тоже, и голосовавшие за его карту выбирают снова.
// Без ведущего раунд не доиграть — начинается следующий
const kick = (room, player, now) => {
    const {phase, players, leader} = room;
    const place = players.indexOf(player);
    room.players = players.filter(q => q !== player);
    room.table = room.table.filter(q => q !== player.card);
    room.discard.push(...[...player.hand, player.card].filter(Boolean));
    room.players.filter(q => q.vote === player.card).forEach(q => q.vote = null);
    if (place <= leader) room.leader--;
    if (place === leader && !['lobby', 'end'].includes(phase)) nextRound(room, now);
    regroup(room, now);
}

// Состав изменился посреди игры: пауза, новый раунд или продолжение текущего
const regroup = (room, now) => {
    const {phase, paused, stopped, deadline} = room;
    if (phase === 'lobby' || phase === 'end') return;

    if (stopped || getActive(room).length < MIN_PLAYERS) {
        if (!paused) Object.assign(room, {paused: deadline - now, deadline: null});
    } else if (getPlaying(room).length < MIN_PLAYERS || phase === 'clue' && getLeader(room).gone) nextRound(room, now);
    else if (paused) Object.assign(room, {paused: null, deadline: now + paused});
}

// Ход игры

// Карта из колоды. Колода кончилась — перемешивается сброс
const draw = (room, player) => {
    if (!room.deck.length) {
        room.deck = shuffle(room.discard);
        room.discard = [];
    }
    player.hand.push(room.deck.pop());
}

// Карта уходит на стол, а взамен сразу новая. Передумал — прежняя карта возвращается в руку
const put = (room, player, card) => {
    player.hand = player.hand.filter(q => q !== card);
    if (player.card === null) draw(room, player);
    else player.hand.push(player.card);
    player.card = card;
}

// settings: deck — номера карт, limit — до скольки очков, think — секунд ведущему, time — секунд остальным, size — карт в руке
const start = (room, settings, now) => {
    const {players} = room;
    const deck = shuffle(settings.deck).slice(0, MAX_DECK);
    Object.assign(room, settings, {
        deck,
        cards: deck.length,
        size: Math.min(settings.size, Math.floor(deck.length / players.length) - 1), // чтобы карт хватило всем
        discard: [],
        stopped: false,
        round: 0,
        leader: Math.floor(Math.random() * players.length)
    });
    players.forEach(q => Object.assign(q, {score: 0, hand: [], card: null}));
    nextRound(room, now);
}

const nextRound = (room, now) => {
    const {players, limit, size, think} = room;
    if (room.round && players.some(q => q.score >= limit)) return finish(room);

    room.discard.push(...players.map(q => q.card).filter(Boolean));
    players.forEach(q => {
        Object.assign(q, {card: null, vote: null, gain: 0, ready: false, wait: false});
        if (!q.hand.includes(q.plan?.card)) q.plan = null; // загаданную заранее карту уже подложили
        while (q.hand.length < size) draw(room, q);
    });

    do room.leader = (room.leader + 1) % players.length;
    while (getLeader(room).gone);
    Object.assign(room, {phase: 'clue', clue: '', note: '', table: [], round: room.round + 1, deadline: now + think, paused: null});
    tick(room, now); // ведущий мог загадать заранее
}

const startPlay = (room, now) => {
    const leader = getLeader(room);
    const {card, clue, note} = leader.plan;
    put(room, leader, card);
    leader.plan = null;
    Object.assign(room, {phase: 'play', clue, note, deadline: now + room.time});
}

const startVote = (room, now) => {
    // Кто не успел, за того карту выбирает случай
    getGuessers(room).filter(q => !q.card).forEach(q => put(room, q, shuffle(q.hand)[0]));
    const table = shuffle(room.players.map(q => q.card).filter(Boolean));
    Object.assign(room, {phase: 'vote', table, deadline: now + room.time});
}

// Угадали все или никто: ведущему 0, остальным проголосовавшим по 2. Иначе ведущему и угадавшим по 3.
// Каждому, кроме ведущего, +1 за голос за его карту
const countScore = (room, now) => {
    const {guessers, right, kind} = getResult(room);
    if (kind === 'some') [getLeader(room), ...right].forEach(q => q.gain += 3);
    else guessers.filter(q => q.vote).forEach(q => q.gain += 2);
    room.players.forEach(q => {
        q.gain += countVotes(room, q);
        q.score += q.gain;
    });
    Object.assign(room, {phase: 'score', deadline: now + SCORE_TIME});
}

const finish = room => Object.assign(room, {phase: 'end', deadline: null, paused: null});

const toLobby = room => Object.assign(room, {phase: 'lobby', size: MIN_SIZE, players: getActive(room)});

// Фаза кончается, когда все сделали ход или вышло время. На паузе и между играми срока нет
const tick = (room, now) => {
    const {phase, deadline, time} = room;
    if (!deadline) return;

    const late = now >= deadline;
    const awaited = getAwaited(room);
    const done = awaited.filter(q => isDone(room, q)).length;

    if (phase === 'clue') getLeader(room).plan ? startPlay(room, now) : late && nextRound(room, now);
    else if (phase !== 'score' && late && !done) room.deadline = now + time; // никто не успел выбрать — ещё столько же
    else if (late || done === awaited.length) ({play: startVote, vote: countScore, score: nextRound})[phase](room, now);
}

// Ход игрока, а без action — просто проверка времени. Невозможный ход не даст сделать экран, поэтому здесь
// проверяется только то, что могло измениться, пока ход шёл до сервера
const act = (room, key, action, data, now) => {
    tick(room, now);
    if (action === 'join') join(room, key, data, now);

    const {phase, paused, players} = room;
    const player = getPlayer(room, key);
    if (!player) return;
    const {card, clue = '', note = ''} = data;
    const target = getPlayer(room, data.target);
    const inHand = player.hand.includes(card);
    const leading = player === getLeader(room);

    if (action === 'leave') leave(room, player, now);
    if (action === 'kick' && target) kick(room, target, now);
    if (action === 'color' && phase === 'lobby') player.color = getFree(getTaken(room, key), data.color);
    // Загадать можно и заранее: карта уйдёт на стол, как только игрок станет ведущим. Пустая ассоциация — передумал
    if (action === 'clue' && inHand) player.plan = clue.trim() ? {card, clue: clue.trim(), note: note.trim()} : null;
    // Ведущий поправил объяснение, пока остальные думают
    if (action === 'note' && leading && player.card) room.note = note.trim();
    if (action === 'pause') {
        room.stopped = data.stopped;
        regroup(room, now);
    }
    if (action === 'finish' && paused) finish(room);
    if (action === 'start' && phase === 'lobby' && players.length >= MIN_PLAYERS) start(room, data, now);
    if (action === 'play' && phase === 'play' && !paused && !leading && inHand) put(room, player, card);
    if (action === 'vote' && phase === 'vote' && !paused && room.table.includes(card)) player.vote = card;
    if (action === 'ready' && phase === 'score') player.ready = true;
    if (action === 'again' && phase === 'end') toLobby(room);
    tick(room, now);
}
