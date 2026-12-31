// Облачная функция из server/ хранит комнаты. На своём компьютере её заменяет server/local.py
const API_URL = location.hostname === 'yugle7.github.io' ? 'https://functions.yandexcloud.net/d4eoqo3pon58j1uqr1bn' : 'api';

// Язык

let S;

const setLanguage = () => {
    const language = navigator.language.startsWith('ru') ? 'ru' : 'en';
    document.documentElement.lang = language;
    S = translations[language];

    document.title = S.title;
    deckWords.insertAdjacentHTML('beforeend', decks.map(q => `<label><input type="checkbox" value="${q.id}"/>${q[language]}</label>`).join(''));
    document.querySelectorAll('[data-i18n]').forEach(q => q.textContent = S[q.dataset.i18n]);
    document.querySelectorAll('[data-i18n-placeholder]').forEach(q => q.placeholder = S[q.dataset.i18nPlaceholder]);
    document.querySelectorAll('[data-i18n-aria-label]').forEach(q => q.setAttribute('aria-label', S[q.dataset.i18nAriaLabel]));
    document.querySelectorAll('.rules').forEach(q => q.innerHTML = S.rules.map(w => `<li>${w}</li>`).join(''));
}

// Элементы

const $ = id => document.getElementById(id);

// 1. Вход

const mainPage = $('main');
const joinForm = $('join-form');
const nameInput = $('name');
const codeField = $('code-field');
const codeInput = $('code');
const errorText = $('error');
const joinButton = joinForm.querySelector('button');
const createButton = $('create');
const toPuzzlesButton = $('to-puzzles');

// Правила и вопрос

const tip = $('tip');
const tipNote = $('tip-note');
const closeTipButton = $('close-tip');
const modal = $('modal');
const modalText = $('modal-text');
const modalNote = $('modal-note');
const modalYes = $('modal-yes');
const modalNo = $('modal-no');

// 2. Комната

const roomPage = $('room');
const roundText = $('round');
const timerText = $('timer');
const soundButton = $('sound');
const helpButton = $('help');
const forwardButton = $('forward');
const exitButton = $('exit');
const pauseButton = $('pause');
const qrBox = $('qr');
const headText = $('head');
const reasonText = $('reason');
const copyButton = $('copy');
const statusText = $('status');
const hintText = $('hint');
const lobby = $('lobby');
const inviteButton = $('invite');
const settings = $('settings');
const deckBlock = $('deck-block');
const deckWords = $('deck-words');
const chosenText = $('chosen');
const settingInputs = settings.querySelectorAll('input');
const cardsGrid = $('cards');
const teamList = $('team');
const playersList = $('players');
const nextButton = $('next');
const pausedModal = $('paused');
const finishButton = $('finish');
const resumeButton = $('resume');

// 3. Задачки

const puzzlePage = $('puzzle');
const puzzleExitButton = $('puzzle-exit');
const puzzleNumber = $('puzzle-number');
const puzzleSkipButton = $('puzzle-skip');
const puzzleClue = $('puzzle-clue');
const puzzleStatus = $('puzzle-status');
const puzzleHint = $('puzzle-hint');
const puzzleCards = $('puzzle-cards');
const puzzleNote = $('puzzle-note');
const puzzleRestartButton = $('puzzle-restart');

// 4. Карта крупно

const big = $('big');
const closeButton = $('close');
const prevButton = $('prev');
const followingButton = $('following');
const bigImage = $('big-image');
const underImage = $('under-image');
const stamp = $('stamp');
const toDraftButton = $('to-draft');
const chooseButton = $('choose');

// 5. Ассоциация к карте

const draftForm = $('draft');
const draftImage = $('draft-image');
const clueInput = $('clue');
const noteInput = $('note');
const giveButton = $('give');
const saveButton = $('save');
const rejectButton = $('reject');

// Состояние

const load = (name, value) => JSON.parse(localStorage.getItem(name)) ?? value;
const save = (name, value) => localStorage.setItem(name, JSON.stringify(value));

// С новой колодой номера карт другие: сохранённое к ним уже не подходит
if (localStorage.getItem('deck') !== String(DECK)) {
    localStorage.setItem('deck', DECK);
    ['rounds', 'answers', 'drafts'].forEach(q => localStorage.removeItem(q));
}

// По ключу игрока узнают в комнате после перезагрузки страницы
const key = localStorage.getItem('key') || crypto.getRandomValues(new Uint32Array(4)).join('-');
localStorage.setItem('key', key);

let saved;        // комната целиком, как она лежит на сервере. Правила в game.js, код комнаты — в адресе после #
let room = null;  // она же на экране: свой ход в ней виден сразу, даже если сервер его ещё не принял
let me;           // игрок в ней
let leader;       // и ведущий
let clock = 0;    // на сколько секунд часы сервера впереди
let offline = false;
let mute;
let tab = 'hand'; // что открыто: стол или рука

let bigCard;
let dragX = null; // где палец взял карту
let dragY;
let shift = 0;    // насколько карту сдвинули вбок
let lift = 0;     // и вверх, чтобы сделать ход
let dragged;      // карту тянули, а не просто тапнули

const drafts = load('drafts', {}); // записанные ассоциации по номерам карт: {clue, note}
let oldDraft;                      // какой была ассоциация, пока её не начали менять

const rounds = load('rounds', []); // раунды из игр с друзьями, они же задачки: {cards, clue, note}
let answers = {...load('answers', {})}; // ответы на задачки: угадал или нет, у пропущенных пусто
let puzzle = null;                 // открытая задачка: {index, cards, right, clue, note, chosen}

let color = load('color', Math.floor(Math.random() * MAX_PLAYERS)); // свой персонаж: сначала случайный, выбранный телефон запомнит
let chosenDecks;                   // колоды, выбранные создателем комнаты

// Генераторы HTML. Комнату присылают чужие телефоны, поэтому текст из неё экранируется,
// а числа приводятся к числам: в разметку не попадёт ничего лишнего

// Одинаково хорошо видны на светлом и на тёмном
const COLORS = ['#d3690c', '#d44f93', '#9256cc', '#98674c', '#556ad8', '#2c965d', '#af8809', '#d53d3a', '#199693', '#a57fb1', '#158dc7', '#769729'];

const escapeHtml = text => text.replace(/[&<>"]/g, q => `&#${q.charCodeAt(0)};`);
const iconHtml = (id, mark) => `<svg class="${mark}"><use href="sprite.svg#${id}"></use></svg>`;
const setIcon = (button, id) => button.querySelector('use').setAttribute('href', `sprite.svg#${id}`);
const crownHtml = iconHtml('leader', 'crown');
const cardUrl = card => `cards/${card}.jpg`;
const smallUrl = card => `cards/small/${card}.jpg`; // для стола и руки
const getColor = player => COLORS[player.color];
const nameHtml = player => `<span style="color: ${getColor(player)}">${escapeHtml(player.name)}</span>`;

// Персонаж из players.webp: 12 картинок, 3 в ряд, у каждого свой цвет. fog — в тумане
const faceHtml = (color, mark = '', css = '') => {
    const x = color % 3 * 50;
    const y = Math.floor(color / 3) * 100 / 3;
    return `<i class="face ${mark}" style="background-color: ${COLORS[color]}; background-position: ${x}% ${y}%; ${css}"></i>`;
}

const cardHtml = (card, mark = '', inside = '') =>
    `<button class="card ${mark}" onclick="toOpen(${card})"><img src="${smallUrl(card)}" alt="${card}"/>${inside}</button>`;

// Хозяин в углу карты, у загаданной он в короне
const ownerHtml = (player, secret) => `<span class="owner">${secret ? crownHtml : ''}${faceHtml(player.color)}</span>`;

const isPlanned = card => card === me.plan?.card;

// Под картой первое слово ассоциации. Загаданная заранее отмечена так же, как на столе: уйдёт туда, когда игрок станет ведущим
const handCardHtml = card => {
    const [word] = drafts[card]?.clue.match(/[^\s.,:;!?…]+/) || [''];
    const owner = isPlanned(card) ? ownerHtml(me, true) : '';
    return cardHtml(card, '', `${owner}<small>${escapeHtml(word)}</small>`);
}

// Места для фишек на карте, в процентах. Верхний левый угол занимает хозяин карты
const SPOTS = [2, 23, 44, 65, 84].flatMap(y => [1, 26, 51, 76].map(x => [x, y])).filter(([x, y]) => x > 40 || y > 20);

// Фишки выбравших падают куда придётся, но у каждой место своё: экран обновится — она не прыгнет
const votesHtml = (card, voters) => {
    const spots = [...SPOTS];
    return voters.map(({color}, i) => {
        const random = n => Math.abs(Math.sin(card * 31 + color * 7 + n) * 10000) % 1;
        const [[x, y]] = spots.splice(Math.floor(random(0) * spots.length), 1);
        return faceHtml(color, 'vote', `
            left: ${x - 5 + random(1) * 10}%;
            top: ${y - 3 + random(2) * 6}%;
            rotate: ${random(3) * 60 - 30}deg;
            animation-delay: ${i * 90}ms
        `);
    }).join('');
}

// Пока угадывают: выбрал карту — остальные чуть бледнее, а свою выбрать нельзя
const tableCardHtml = card => {
    const chosen = card === me.vote;
    const mark = room.phase === 'vote' && card === me.card ? 'own' : me.vote && !chosen ? 'pale' : '';
    return cardHtml(card, mark, chosen ? votesHtml(card, [me]) : '');
}

// Ответ известен: ясной остаётся загаданная карта, своя ошибка бледнее, остальные уходят в туман
const getMark = (secret, chosen) => secret ? '' : chosen ? 'pale' : 'mist';

// В итогах в углу карты её хозяин, а на ней все, кто её выбрал. Своя фишка первая, поэтому остаётся, где лежала
const scoreCardHtml = card => {
    const {players} = room;
    const owner = players.find(q => q.card === card);
    const secret = owner === leader;
    const voters = players.filter(q => q.vote === card).sort((a, b) => (b === me) - (a === me));
    return cardHtml(card, getMark(secret, card === me.vote), ownerHtml(owner, secret) + votesHtml(card, voters));
}

// В задачках хозяина у карты нет: на загаданной только корона, а на выбранной своя фишка
const puzzleCardHtml = card => {
    if (!puzzle.chosen) return cardHtml(card);
    const secret = card === puzzle.right;
    const chosen = card === puzzle.chosen;
    const crown = secret ? crownHtml : '';
    const vote = chosen ? votesHtml(card, [{color}]) : '';
    return cardHtml(card, getMark(secret, chosen), crown + vote);
}

// Кто вышел или опоздал — серый
const getFade = player => player.gone || player.wait ? 'fade' : '';

// Создатель комнаты может удалить любого, кроме себя: нажать на него
const onKick = player => me === getHost(room) && player !== me && !player.gone ? `onclick="toKick(${room.players.indexOf(player)})"` : '';

// До игры на столе все персонажи. Свободный — в тумане: нажал — и теперь он твой
const seatHtml = (_, i) => {
    const player = room.players.find(q => q.color === i);
    if (!player) return `<li>
        <button onclick="toSeat(${i})" aria-label="${S.color} ${i + 1}">${faceHtml(i, 'fog')}</button>
        <span>&nbsp;</span>
    </li>`;
    const isNew = playersList.children[i]?.querySelector('.fog'); // только что занят — перевернётся
    return `<li ${onKick(player)}>${faceHtml(i, isNew ? 'new' : '')}${nameHtml(player)}</li>`;
}

// В игре наверху фишки с очками. Кого ждём, тот в тумане, а в итогах — только когда сам уже готов дальше.
// На своей фишке карты: нажал — стол и рука поменялись местами. Заштрихованы — рука закрыта
const chipHtml = player => {
    const {phase} = room;
    const waited = (phase !== 'score' || me.ready) && isAwaited(room, player);
    const canSwap = player === me && phase !== 'clue';
    return `<li class="${getFade(player)}" style="color: ${getColor(player)}" data-color="${+player.color}"
        title="${escapeHtml(player.name)}" ${canSwap ? 'onclick="toSwap()"' : onKick(player)}>
        ${player === leader ? crownHtml : ''}
        ${faceHtml(player.color, waited ? 'fog' : '')}
        ${phase === 'score' && player.gain ? `<b>+${+player.gain}</b>` : ''}
        ${canSwap ? iconHtml(tab === 'table' ? 'backs' : 'hand', 'fan') : ''}
        ${+player.score}
    </li>`;
}

// В конце игры корона у победителя, а линия под строкой — дорожка до победы
const resultHtml = player => {
    const {players, limit} = room;
    const best = Math.max(1, ...players.map(q => +q.score));
    return `<li class="${getFade(player)}" ${onKick(player)}
        style="--own: ${getColor(player)}; --part: ${Math.min(100, player.score / limit * 100)}%">
        <span class="player">${+player.score === best ? crownHtml : ''}${nameHtml(player)}</span>
        <b>${+player.score}</b>
    </li>`;
}

// Связь с сервером

const getNow = () => Date.now() / 1000 + clock;

// v — версия комнаты, которую телефон уже знает, next — комната после хода, если он сделан.
// Комната в ответе есть, только если на сервере другая версия: тогда ход не принят
const send = async (id = '', v = 0, next) => {
    // JSON уходит обычным текстом: так браузер не шлёт предварительный запрос OPTIONS
    const body = JSON.stringify({id, v, room: next});
    const res = await fetch(API_URL, {method: 'POST', body}).then(q => q.ok ? q.json() : null).catch(() => null);
    if (res) clock = res.now - Date.now() / 1000;
    setOffline(!res);
    return res;
}

// Комната после хода, а если он ничего не изменил — прежняя
const makeMove = (old, action, data = {}) => {
    const next = structuredClone(old);
    act(next, key, action, data, getNow());
    if (JSON.stringify(next) === JSON.stringify(old)) return old;
    next.v++;
    return next;
}

// Ход делается на телефоне, на сервер уходит готовая комната. Если кто-то успел раньше, ход повторяется в свежей,
// и так же, если просто вышло время.
// Возвращает комнату, null — её больше нет, undefined — нет связи
const exchange = async (old, action, data, next = makeMove(old, action, data)) => {
    const res = await send(old.id, old.v, next === old ? undefined : next);
    if (!res) return;
    if (res.room && (action || next !== old)) return exchange(res.room, action, data);
    return 'room' in res ? res.room : next;
}

const setOffline = value => {
    if (offline === value) return;
    offline = value;
    [createButton, joinButton, nextButton, forwardButton, pauseButton, finishButton, resumeButton].forEach(q => q.disabled = offline);
    createButton.textContent = offline ? S.offline : S.create;
    codeField.hidden = offline;
    if (room) setRoom();
}

window.onoffline = () => setOffline(true);
window.ononline = () => send();

let sending = Promise.resolve(); // ходы уходят на сервер по одному, чтобы второй не обогнал первый

// Свой ход виден сразу, а на сервер уходит следом. Нет связи — дождётся её, а если стал невозможен, на экран
// вернётся комната с сервера. Без action — просто вопрос, что нового
const toAct = async (action, data) => {
    const old = saved;
    const next = makeMove(old, action, data);
    const toSend = () => exchange(saved, action, data, saved === old ? next : undefined);
    const toInsist = async () => {
        while (room?.id === old.id) {
            const res = await toSend();
            if (res !== undefined) return res;
            await new Promise(q => setTimeout(q, 1500));
        }
    }
    if (action) {
        toRoom(next);
        sending = sending.then(toInsist);
    }

    const res = await (action ? sending : toSend());
    if (room?.id !== old.id) return; // уже вышли
    if (res === null) return toRoom(null);
    if (res?.v > saved.v) saved = res;
    if (saved.v > room.v || room === next && res !== next) toRoom(saved);
}

// Через сколько снова спросить сервер, мс. Пока думаешь сам, без тебя ничего не решится: спросим, когда выйдет время
const getDelay = () => {
    if (offline || !room?.deadline) return 3000;
    return isAwaited(room, me) ? Math.max(1500, (room.deadline - getNow()) * 1000) : 1500;
}

let pollTimer;

const setPoll = () => {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(poll, getDelay());
}

// Вне комнаты сервер спрашиваем, только пока ждём возвращения связи
const poll = async () => {
    if (!document.hidden) {
        if (room) await toAct();
        else if (offline) await send();
    }
    setPoll();
}

// Страницы

const showPage = page => [mainPage, roomPage, puzzlePage].forEach(q => q.hidden = q !== page);

const toMain = (error = '') => {
    if (room) codeInput.value = room.id;
    errorText.textContent = error;
    room = null;
    puzzle = null;
    toClose();
    closeDraft();
    closeTip();
    closeModal();
    showPage(mainPage);
    setWakeLock();
}

const toRoom = next => {
    if (!next) return toMain(S.errors.room);
    if (next === room) return; // ничего нового
    const player = getPlayer(next, key);
    if (!player || player.gone) return toMain(S.errors.out);

    if (!room) saved = next; // только что вошли
    const wasMyTurn = isMyTurn();
    const changed = room?.phase !== next.phase || room.round !== next.round;
    const moved = changed || me.card !== player.card;
    room = next;
    me = player;
    leader = getLeader(room);
    puzzle = null;
    history.replaceState(null, '', '#' + room.id);

    const {phase} = room;
    if (moved) tab = room.table.length || me.card ? 'table' : 'hand';
    if (changed || room.paused) toClose();
    if (changed) {
        scrollTo(0, 0);
        // Записанное сохранено, а время идёт
        if (isMyTurn() && phase !== 'clue' || phase === 'end') closeDraft();
        if (phase === 'score') saveRound();
    }
    if (isMyTurn() && (changed || !wasMyTurn)) toSignal();
    showPage(roomPage);
    setRoom();
    setTimer();
    setWakeLock();
    setPoll();
    preload();
}

// Карты грузятся заранее, пока лежат рубашкой вверх или в закрытой руке: откроются уже готовыми
const preload = () => [...me.hand, ...room.players.map(q => q.card)].filter(Boolean).forEach(q => new Image().src = smallUrl(q));

const isMyTurn = () => room && !room.paused && room.phase !== 'score' && isAwaited(room, me);

// Ваш ход: вибрация и два коротких тона

let audio;

const toSignal = () => {
    navigator.vibrate?.(200);
    if (mute || !audio) return;
    [660, 880].forEach((frequency, i) => {
        const tone = audio.createOscillator();
        const volume = audio.createGain();
        const start = audio.currentTime + i * 0.15;
        tone.frequency.value = frequency;
        volume.gain.setValueAtTime(0.2, start);
        volume.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
        tone.connect(volume).connect(audio.destination);
        tone.start(start);
        tone.stop(start + 0.3);
    });
}

// Браузер разрешает звук только после касания
document.addEventListener('click', () => {
    audio ||= new AudioContext();
    audio.resume();
});

const setMute = value => {
    mute = value;
    localStorage.setItem('mute', mute ? '1' : '');
    setIcon(soundButton, mute ? 'mute' : 'sound');
}

// Экран не гаснет, пока идёт игра. Свернули приложение — браузер снимает запрет сам

let wakeLock = null;

const setWakeLock = () => {
    if (room && room.phase !== 'end' && !document.hidden) {
        wakeLock ||= navigator.wakeLock?.request('screen').catch(() => null);
    } else {
        wakeLock?.then(q => q?.release());
        wakeLock = null;
    }
}

// Вернулся в игру — сразу узнаёт, что в ней нового
document.onvisibilitychange = () => {
    setWakeLock();
    poll();
}

// Раунд, где угадали не все, становится задачкой
const saveRound = () => {
    const {table, clue, note} = room;
    const {voters, right, kind} = getResult(room);
    const {card, name} = leader;
    if (kind !== 'some' || rounds.some(q => q.clue === clue && q.cards[0] === card)) return;

    const cards = [card, ...table.filter(q => q !== card)];
    rounds.push({cards, clue, note: note || S.savedNote(name, right.length, voters.length)});
    save('rounds', rounds);
}

const setTimer = () => {
    const left = room?.deadline ? Math.max(0, Math.ceil(room.deadline - getNow())) : '';
    timerText.textContent = left;
    timerText.className = left !== '' && left <= 10 && isMyTurn() ? 'red' : 'yellow';
}

// Скольких не хватает, чтобы играть
const getNeed = () => MIN_PLAYERS - getActive(room).length;

// Статус и подсказка под ним: что происходит, что делать, а если делать нечего — кого ждём
const getTexts = () => {
    const {phase, paused} = room;
    const need = getNeed();
    const host = getHost(room);
    const awaited = room.players.filter(q => isAwaited(room, q)).map(nameHtml).join(', ');

    if (phase === 'lobby') return [need > 0 ? S.needPlayers(need) : me === host ? S.canStart : S.waitStart(host.name), S.toSeat];
    if (phase === 'end') return ['', ''];
    if (paused) return [S.pause, need > 0 ? S.missing(need) : S.stopped];
    if (phase === 'score') {
        const {voters, right, kind} = getResult(room);
        return [me.wait ? S.late : S.result[kind](right.length, voters.length), me.ready ? S.waitFor(awaited) : S.toNext];
    }
    if (me.wait) return [S.late, ''];
    if (me === leader) return [S.leader, phase === 'clue' ? S.yourClue : S.waitFor(awaited)];
    if (phase === 'clue') return [S.waitClue(leader.name), ''];
    if (isDone(room, me)) return [S.wait, awaited];
    return [phase === 'play' ? S.yourPlay : S.yourVote(leader.name), ''];
}

// Кнопка внизу. Пусто — нажимать нечего
const getNextText = () => {
    const {phase} = room;
    const need = getNeed();
    if (phase === 'lobby') return me === getHost(room) && need <= 0 ? S.start : '';
    if (phase === 'end') return S.again;
    return need > 0 ? S.finish : '';
}

// Пока карты подкладывают, на столе видна только своя
const getCards = () => {
    if (puzzle) return puzzle.cards;
    if (tab === 'hand') return me.hand;
    return room.phase === 'play' && me.card ? [me.card] : room.table;
}

// Чужие карты лежат рубашкой вверх
const getBacks = () => tab === 'table' && room.phase === 'play' ? room.players.filter(q => q.card && q !== me) : [];

const setRoom = () => {
    const {id, phase, round, clue, note, paused, stopped, deadline} = room;
    const inLobby = phase === 'lobby';
    const inGame = !inLobby && phase !== 'end';
    const isHost = me === getHost(room);
    const held = paused && stopped; // на паузе не из-за нехватки игроков
    const [status, hint] = getTexts();

    roundText.textContent = inGame ? `${S.round} ${round}` : S.title;
    headText.textContent = inGame ? clue : inLobby ? id : S.end;
    headText.classList.toggle('clue', inGame);
    reasonText.textContent = phase === 'score' ? note : '';
    copyButton.hidden = !inLobby;
    forwardButton.hidden = phase !== 'score' || !!paused || me.ready;
    pausedModal.hidden = !(isHost && held);
    pauseButton.hidden = !(isHost && (held || deadline));
    exitButton.hidden = !pauseButton.hidden;
    statusText.textContent = offline ? S.offline : status;
    statusText.classList.toggle('red', offline);
    hintText.innerHTML = hint;

    lobby.hidden = !inLobby;
    if (inLobby) qrBox.innerHTML = qrHtml(location.href);
    settings.hidden = deckBlock.hidden = !inLobby || !isHost;

    teamList.hidden = cardsGrid.hidden = !inGame;
    playersList.hidden = inGame;
    setTeam();
    setCards();
    setPlayers();
    setGive();

    nextButton.className = paused ? 'button red' : 'button main';
    nextButton.textContent = getNextText();
}

const byScore = players => [...players].sort((a, b) => b.score - a.score);

// Кто обогнал, тот переезжает на новое место
const setTeam = () => {
    const spots = {};
    [...teamList.children].forEach(q => spots[q.dataset.color] = q.getBoundingClientRect());
    teamList.innerHTML = byScore(room.players).map(chipHtml).join('');
    [...teamList.children].forEach(q => {
        const {x, y} = q.getBoundingClientRect();
        const old = spots[q.dataset.color] || {x, y};
        q.animate([{translate: `${old.x - x}px ${old.y - y}px`}, {translate: '0 0'}], {duration: 600, easing: 'ease-in-out'});
    });
}

// Все персонажи до игры и таблица после неё
const setPlayers = () => {
    const {phase, players} = room;
    playersList.className = phase;
    playersList.innerHTML = (phase === 'lobby' ? COLORS.map(seatHtml) : byScore(players).map(resultHtml)).join('');
}

// Карты те же — перерисовывать незачем, и фишки не падают заново
let cardsHtml;

const setCards = () => {
    const toHtml = tab === 'hand' ? handCardHtml : room.phase === 'score' ? scoreCardHtml : tableCardHtml;
    const html = [
        ...getCards().map(q => toHtml(+q)),
        ...getBacks().map(() => '<div class="back"></div>')
    ].join('') || `<small>${S.noCards}</small>`;
    if (html !== cardsHtml) cardsGrid.innerHTML = cardsHtml = html;
}

const toSwap = () => {
    tab = tab === 'table' ? 'hand' : 'table';
    setTeam();
    setCards();
}

// Карта крупно

// Что можно сделать картой — надпись на ней. Пусто — карту можно только рассмотреть
const getMove = card => {
    if (puzzle) return puzzle.chosen ? '' : S.solve;
    const {phase, paused, table} = room;
    const inHand = me.hand.includes(card);
    if (paused || me.wait) return '';
    if (phase === 'clue' && me === leader && inHand) return S.toClue;
    if (phase === 'play' && me !== leader && inHand) return S.toPlay;
    if (phase === 'vote' && me !== leader && table.includes(card) && card !== me.card) return S.toVote;
    return '';
}

// Ведущий может поправить объяснение к своей карте, пока остальные думают
const canExplain = card => !puzzle && me === leader && card === me.card;

// Пока большая картинка грузится, на её месте растянута маленькая
const setImage = (image, card) => {
    image.removeAttribute('src'); // иначе всё это время видна прежняя карта
    image.style.backgroundImage = `url(${smallUrl(card)})`;
    image.onerror = () => image.removeAttribute('src'); // нет сети — останется маленькая
    image.src = cardUrl(card);
}

const toOpen = card => {
    const move = getMove(card);
    bigCard = card;
    setImage(bigImage, card);
    setDrag(0, 0);
    stamp.textContent = move;
    chooseButton.title = move;
    // Ведущий загадывает там же, где записывают ассоциацию, поэтому ему хватает карандаша
    chooseButton.hidden = !move || room?.phase === 'clue';
    toDraftButton.hidden = puzzle || tab !== 'hand' && !canExplain(card);
    big.hidden = false;
}

const toClose = () => {
    dragX = null;
    big.hidden = true;
}

// Листание по кругу: step = 1 вперёд, -1 назад
const getNext = step => {
    const cards = getCards();
    return cards[(cards.indexOf(bigCard) + step + cards.length) % cards.length];
}

const LIFT = 100; // отсюда карту можно отпустить, и ход сделан

const dragCss = (x, y) => `translate(${x}px, ${-y}px) rotate(${x / 25}deg)`;

// Вбок — листать, вверх — сделать ход: подпись проступает, пока карту тянут
const setDrag = (x, y) => {
    // Соседняя карта меняется, только когда меняется сторона
    if (x && Math.sign(x) !== Math.sign(shift)) setImage(underImage, getNext(x < 0 ? 1 : -1));
    shift = x;
    lift = y;
    bigImage.style.transform = dragCss(x, y);
    underImage.hidden = !x;
    stamp.style.opacity = Math.min(1, y / LIFT);
}

// Улетает копия карты, а под ней уже лежит новая: листать можно, не дожидаясь конца полёта
const toFlip = step => {
    const flying = bigImage.cloneNode();
    flying.removeAttribute('id');
    bigImage.after(flying);
    flying.animate([
        {transform: dragCss(shift, 0)},
        {transform: dragCss(-step * (innerWidth + bigImage.offsetWidth), 0)}
    ], {duration: 400, easing: 'ease-out'}).onfinish = () => flying.remove();

    toOpen(getNext(step));
}

prevButton.onclick = () => toFlip(-1);
followingButton.onclick = () => toFlip(1);

const onControl = e => e.target.closest('button');

big.onpointerdown = e => {
    if (onControl(e)) return;
    dragged = false;
    dragX = e.isPrimary ? e.clientX : null; // второй палец — это масштаб
    dragY = e.clientY;
    setDrag(0, 0);
}

big.onpointermove = e => {
    if (dragX === null) return;
    big.setPointerCapture(e.pointerId);
    const x = e.clientX - dragX;
    const y = dragY - e.clientY;
    if (y > Math.abs(x) && getMove(bigCard)) setDrag(0, y);
    else setDrag(x, 0);
    dragged ||= Math.hypot(x, y) > 5;
}

big.onpointerup = () => {
    if (dragX === null) return;
    dragX = null;
    if (Math.abs(shift) > 60) return toFlip(shift < 0 ? 1 : -1);
    const chosen = lift > LIFT;
    bigImage.animate([{transform: dragCss(shift, lift)}, {transform: dragCss(0, 0)}], {duration: 200, easing: 'ease-out'});
    setDrag(0, 0);
    if (chosen) toChoose();
}

big.onpointercancel = () => {
    dragX = null;
    setDrag(0, 0);
}

// Тап по карте закрывает её, а конец перетаскивания — нет
big.onclick = e => {
    if (!dragged && !onControl(e)) toClose();
}

document.onkeydown = e => {
    if (e.key === 'Escape') closeTip();
    if (!draftForm.hidden) {
        if (e.key === 'Escape') toReject();
        return; // остальные клавиши — текст
    }
    if (big.hidden) return;
    if (e.key === 'Escape') toClose();
    if (e.key === 'ArrowLeft') toFlip(-1);
    if (e.key === 'ArrowRight') toFlip(1);
}

closeButton.onclick = toClose;

const toChoose = () => {
    if (room?.phase === 'clue') return toDraft();
    toClose();
    puzzle ? toSolve(bigCard) : toAct(room.phase, {card: bigCard});
}

chooseButton.onclick = toChoose;

// Ассоциация к карте. Сохраняется, пока её пишут: экран может закрыться сам, когда подойдёт ход

const toDraft = () => {
    oldDraft = drafts[bigCard];
    const {clue = '', note = ''} = oldDraft || {};
    setImage(draftImage, bigCard);
    clueInput.value = clue;
    clueInput.disabled = canExplain(bigCard); // её уже видят все
    noteInput.value = note;
    draftForm.hidden = false;
    setHeights();
    setGive();
}

// Пока ассоциацию пишут, карта может уйти на стол
const setGive = () => {
    const planned = isPlanned(bigCard);
    giveButton.hidden = !me.hand.includes(bigCard);
    giveButton.textContent = planned ? S.toUnplan : S.toClue;
    giveButton.disabled = !planned && !clueInput.value.trim();
}

const closeDraft = () => draftForm.hidden = true;

// Поля растут вместе с текстом
const setHeights = () => [clueInput, noteInput].forEach(q => {
    q.style.height = 'auto';
    q.style.height = q.scrollHeight + 2 + 'px'; // и рамка
});

const saveDraft = draft => {
    drafts[bigCard] = draft;
    save('drafts', drafts);
}

draftForm.oninput = () => {
    saveDraft({clue: clueInput.value, note: noteInput.value});
    setHeights();
    setGive();
}

toDraftButton.onclick = toDraft;

const toReject = () => {
    saveDraft(oldDraft);
    closeDraft();
    setCards();
}

rejectButton.onclick = toReject;

// Не ведущий загадывает заранее: карта дождётся его очереди
const toGive = draft => toAct('clue', {card: bigCard, ...draft});

saveButton.onclick = () => {
    closeDraft();
    setCards();
    if (isPlanned(bigCard)) toGive(drafts[bigCard]);
    if (canExplain(bigCard)) toAct('note', drafts[bigCard]);
}

draftForm.onsubmit = e => {
    e.preventDefault();
    closeDraft();
    toClose();
    toGive(isPlanned(bigCard) ? {} : drafts[bigCard]); // без ассоциации — передумал
}

// Задачки

// Первая нерешённая задачка, начиная с номера from. Пропущенные ещё вернутся по кругу
const toPuzzle = from => {
    const all = getPuzzles();
    const index = all.map((_, i) => (from + i) % all.length).find(i => getAnswer(all[i]) == null);
    const next = all[index];
    puzzle = next ? {...next, index, cards: shuffle(next.cards), right: next.cards[0]} : {cards: []};
    setPuzzle();
    showPage(puzzlePage);
    scrollTo(0, 0);
}

const getPuzzles = () => [
    ...puzzles.map(q => {
        const [clue, note] = q[document.documentElement.lang];
        return {cards: q.cards, clue, note};
    }),
    ...rounds
];

// Ответ помнится по загаданной карте и ассоциации, а не по номеру: задачки бывают новые и удалённые
const getKey = (card, clue) => `${card} ${clue}`;
const getAnswer = ({cards, clue}) => answers[getKey(cards[0], clue)];

const toSolve = card => {
    const {right, clue} = puzzle;
    puzzle.chosen = card;
    answers[getKey(right, clue)] = card === right;
    save('answers', answers);
    setPuzzle();
}

const setPuzzle = () => {
    const {index, cards, clue, note, chosen, right} = puzzle;
    const all = getPuzzles();

    puzzleNumber.textContent = clue ? `${S.puzzle} ${index + 1}` : S.title;
    puzzleClue.textContent = clue || S.end;
    puzzleClue.classList.toggle('clue', !!clue);
    puzzleStatus.textContent = S.guessed(all.filter(getAnswer).length, all.length);
    puzzleHint.textContent = !clue ? S.solvedAll : !chosen ? S.guess : chosen === right ? S.right : S.wrong;
    puzzleCards.innerHTML = cards.map(puzzleCardHtml).join('');
    puzzleNote.textContent = chosen ? note : '';
    puzzleSkipButton.classList.toggle('active', !!chosen);
    puzzleSkipButton.hidden = !clue;
    puzzleRestartButton.hidden = !!clue;
}

// Карты всех задачек сохраняет service worker: после первого захода сеть уже не нужна.
// Скачиваются по одной, чтобы не мешать открытой задачке
const savePuzzles = async () => {
    const worker = navigator.serviceWorker;
    if (!worker) return;
    if (!worker.controller) await new Promise(q => worker.addEventListener('controllerchange', q, {once: true})); // самый первый вход
    const cards = [...new Set(puzzles.flatMap(q => q.cards))];
    for (const url of [...cards.map(smallUrl), ...cards.map(cardUrl)]) await fetch(url).then(q => q.blob()).catch(() => {});
}

toPuzzlesButton.onclick = () => {
    toPuzzle(0);
    savePuzzles();
}

puzzleSkipButton.onclick = () => toPuzzle(puzzle.index + 1);

puzzleRestartButton.onclick = () => {
    answers = {};
    save('answers', answers);
    toPuzzle(0);
}

puzzleExitButton.onclick = () => toMain();

// Кнопки

const toSeat = i => {
    color = i;
    save('color', color);
    toAct('color', {color});
}

const toJoin = async old => {
    localStorage.setItem('name', nameInput.value);
    const next = await exchange(old, 'join', {name: nameInput.value, color});
    if (next) getPlayer(next, key) ? toRoom(next) : toMain(S.errors.full);
}

const toEnter = async id => {
    const res = await send(id);
    if (res) res.room ? toJoin(res.room) : toMain(S.errors.room);
}

// Колоды: выбор хранится на телефоне создателя

const setChosen = ids => {
    chosenDecks = decks.filter(q => ids.includes(q.id));
    deckWords.querySelectorAll('input').forEach(q => q.checked = ids.includes(q.value));
    chosenText.textContent = chosenDecks.map(q => q[document.documentElement.lang]).join(', ') || S.allDecks;
    save('chosen', ids);
}

deckWords.onchange = () => setChosen([...deckWords.querySelectorAll(':checked')].map(q => q.value));
$('all-decks').onclick = () => setChosen([]);

// Номера карт без повторов. Не выбрана ни одна колода — играем всеми, кроме эротики
const getDeck = () => {
    const playing = chosenDecks.length ? chosenDecks : decks.filter(q => q.id !== 'adult');
    return [...new Set(playing.flatMap(q => q.cards))];
}

// Код новой комнаты — случайный, пока не попадётся свободный
const toCreate = async () => {
    const id = String(Math.floor(10000 + Math.random() * 90000));
    const res = await send(id);
    if (res) res.room ? toCreate() : toJoin(newRoom(id, getDeck().length));
}

// Имя из одних пробелов — пустое
nameInput.onchange = () => nameInput.value = nameInput.value.trim();

joinForm.onsubmit = e => {
    e.preventDefault();
    codeInput.value ? toEnter(codeInput.value) : codeInput.focus();
}

createButton.onclick = () => nameInput.reportValidity() && toCreate();

// Настройки игры хранятся на телефоне создателя и попадают в комнату вместе с началом игры
const getSettings = () => {
    const res = {};
    settingInputs.forEach(q => res[q.id] = q.value = Math.max(q.min, Math.min(q.max, q.value)));
    save('settings', res);
    return {...res, deck: getDeck()};
}

settings.onchange = getSettings;

nextButton.onclick = () => {
    if (room.paused) return toAct('finish');
    if (room.phase === 'lobby') return toAct('start', getSettings());
    toAct('again');
}

forwardButton.onclick = () => toAct('ready');

// Создатель не выходит, а ставит игру на паузу: дальше её можно закончить или возобновить
pauseButton.onclick = () => toAct('pause', {stopped: true});
resumeButton.onclick = () => toAct('pause', {stopped: false});
finishButton.onclick = () => toAct('finish');

// Галочка на секунду вместо значка: код скопирован
copyButton.onclick = () => navigator.clipboard.writeText(room.id).then(() => {
    setIcon(copyButton, 'done');
    setTimeout(() => setIcon(copyButton, 'copy'), 1000);
}, () => {});

inviteButton.onclick = () => navigator.share
    ? navigator.share({title: S.title, url: location.href}).catch(() => {})
    : navigator.clipboard.writeText(location.href);

// Вернуться можно по тому же коду: он остаётся в поле
const toExit = () => {
    exchange(saved, 'leave');
    toMain();
    history.replaceState(null, '', location.pathname);
}

exitButton.onclick = () => ['lobby', 'end'].includes(room.phase)
    ? toExit()
    : showModal(S.exitQuestion, toExit, S.exitNote(room.id));

const toKick = i => {
    const player = room.players[i];
    showModal(S.kickQuestion, () => toAct('kick', {target: player.key}), player.name, getColor(player));
}

soundButton.onclick = () => {
    setMute(!mute);
    toSignal();
}

// Правила

const closeTip = () => tip.classList.remove('open');

helpButton.onclick = () => {
    tipNote.textContent = S.toReturn(room.id);
    tip.classList.add('open');
}
closeTipButton.onclick = closeTip;
tip.onclick = e => e.target === tip && closeTip();

// Вопрос «Да / Нет». Под ним серое пояснение или имя игрока его цветом

const showModal = (text, action, note, color = '') => {
    modalText.textContent = text;
    modalNote.textContent = note;
    modalNote.className = color && 'name';
    modalNote.style.color = color;
    modalYes.onclick = () => {
        closeModal();
        action();
    }
    modal.hidden = false;
    modalYes.focus(); // Enter — «Да»
}

const closeModal = () => modal.hidden = true;

modalNo.onclick = closeModal;
modal.onclick = e => e.target === modal && closeModal();

window.onhashchange = () => location.reload();

// Запуск

(function () {
    setLanguage();
    setMute(!!localStorage.getItem('mute'));
    nameInput.value = localStorage.getItem('name') || '';
    const saved = load('settings', {});
    settingInputs.forEach(q => q.value = saved[q.id] || q.value);
    setChosen(load('chosen', []));

    const id = location.hash.slice(1);
    codeInput.value = id;
    // По ссылке друга комната откроется, только если игрок уже в ней, иначе — вход с готовым кодом
    const entered = send(id); // без кода это просто проверка связи
    if (id) entered.then(res => res?.room && getPlayer(res.room, key) ? toRoom(res.room) : toMain());
    else toMain();

    setInterval(setTimer, 500);
    poll();
})();
