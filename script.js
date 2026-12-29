// Облачная функция из server/. На своём компьютере API отдаёт server/local.py
const API_URL = location.hostname === 'yugle7.github.io' ? 'https://functions.yandexcloud.net/d4eoqo3pon58j1uqr1bn' : 'api';
const POLL = 1500;

// Язык

let S;

const setLanguage = () => {
    const language = navigator.language.startsWith('ru') ? 'ru' : 'en';
    document.documentElement.lang = language;
    S = translations[language];

    document.title = S.title;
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
const exitButton = $('exit');
const qrBox = $('qr');
const headText = $('head');
const copyButton = $('copy');
const statusText = $('status');
const hintText = $('hint');
const lobby = $('lobby');
const inviteButton = $('invite');
const settings = $('settings');
const settingInputs = settings.querySelectorAll('input');
const deal = $('deal');
const tabButtons = [$('table'), $('hand')];
const cardsGrid = $('cards');
const playersList = $('players');
const nextButton = $('next');

// 3. Задачки

const puzzlePage = $('puzzle');
const puzzleExitButton = $('puzzle-exit');
const puzzleScore = $('puzzle-score');
const puzzleSkipButton = $('puzzle-skip');
const puzzleClue = $('puzzle-clue');
const puzzleStatus = $('puzzle-status');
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
const noMoveText = $('no-move');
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

let key;          // секрет игрока: по нему сервер узнаёт его после перезагрузки страницы
let room = '';    // код комнаты, он же в адресе после #
let state = null; // что видит игрок, ответ сервера (view в server/game.py)
let offline = false;
let deadline;
let tab = 'hand'; // что открыто: стол или рука, они же table и hand в state
let bigCard;
let dragX = null; // где палец взял карту
let dragY;
let shift = 0;    // насколько карту сдвинули вбок
let lift = 0;     // и вверх, чтобы сделать ход
let dragged;      // карту тянули, а не просто тапнули

let drafts = {};   // записанные ассоциации по номерам карт: {clue, note}
let oldDraft;      // какой была ассоциация, пока её не начали менять

let puzzle = null; // открытая задачка: {index, cards, right, clue, note, chosen}
let rounds = [];   // раунды из игр с друзьями, они же задачки: {cards, clue, note}
let mute;
let answers = [];  // ответы на задачки: угадал или нет, у пропущенных пусто

const load = (name, value) => JSON.parse(localStorage.getItem(name)) || value;
const save = (name, value) => localStorage.setItem(name, JSON.stringify(value));

// Генераторы HTML

const escapeHtml = text => text.replace(/[&<>"]/g, q => `&#${q.charCodeAt(0)};`);
const iconHtml = (id, color) => `<svg class="${color}"><use href="sprite.svg#${id}"></use></svg>`;
const cardUrl = card => `cards/${card}.jpg`;

const cardHtml = (card, mark, names = '') =>
    `<button class="card ${mark}" onclick="toOpen(${card})"><img src="${cardUrl(card)}" alt="${card}"/>${names}</button>`;

// Под картой первое слово ассоциации. В рамке — загаданная заранее: уйдёт на стол, когда игрок станет ведущим
const handCardHtml = card => {
    const [word] = drafts[card]?.clue.match(/[^\s.,:;!?…]+/) || [''];
    return cardHtml(card, card === state.plan ? 'planned' : '', `<small>${escapeHtml(word)}</small>`);
}

const tableCardHtml = card => {
    const {phase, players, leader} = state;
    const mark = card === state.vote ? 'chosen' : phase === 'vote' && card === state.card ? 'own' : '';
    if (phase !== 'score') return cardHtml(card, mark);

    const owner = players.findIndex(q => q.card === card);
    const voters = players.filter(q => q.vote === card).map(q => escapeHtml(q.name));
    return cardHtml(card, mark, `
        <span class="${owner === leader ? 'yellow' : ''}">${escapeHtml(players[owner].name)}</span>
        <small>${voters.join(', ')}</small>
    `);
}

const puzzleCardHtml = card => {
    const {chosen, right} = puzzle;
    return cardHtml(card, !chosen ? '' : card === right ? 'right' : card === chosen ? 'wrong' : '');
}

// Сколько игроков голосовали и сколько из них угадали
const getResult = () => {
    const {players, leader} = state;
    const votes = players.map(q => q.vote).filter(Boolean);
    return {voters: votes.length, right: votes.filter(q => q === players[leader].card).length};
}

// За что очки: «+3 верный ответ, +1 за голоса»
const getReasons = i => {
    const {players, leader} = state;
    const player = players[i];
    const {right, voters} = getResult();
    const votes = i === leader ? 0 : players.filter(q => q.vote && q.vote === player.card).length;
    const points = player.gain - votes;
    const reason = i !== leader && points === 3 ? S.gainRight
        : !right ? S.gainNone
        : right === voters ? S.gainAll : S.gainSome;
    return [
        (points || i === leader) && `+${points} ${reason}`,
        votes && `+${votes} ${S.gainVotes}`
    ].filter(Boolean).join(', ');
}

const playerHtml = i => {
    const {phase, players, leader, host, me} = state;
    const player = players[i];
    const leading = i === leader && ['clue', 'play', 'vote'].includes(phase);
    const icon = leading ? iconHtml('leader', 'yellow') : player.done ? iconHtml('done', 'green') : '';
    return `<li class="row ${player.gone || player.wait ? 'fade' : ''}">
        <span class="${i === me ? 'green' : ''}">${escapeHtml(player.name)}</span>
        ${icon}
        ${me === host && i !== me && !player.gone ? `<button onclick="toKick(${i})" aria-label="${S.kick}">${iconHtml('close', '')}</button>` : ''}
        ${player.gain ? `<span class="green">+${player.gain}</span>` : ''}
        ${phase === 'lobby' ? '' : `<b>${player.score}</b>`}
        ${phase === 'score' ? `<small>${getReasons(i)}</small>` : ''}
    </li>`;
}

// Связь с сервером

// JSON уходит обычным текстом: так браузер не шлёт предварительный запрос OPTIONS
const send = async (action, data) => {
    const body = JSON.stringify({action, room, key, name: nameInput.value, ...data});
    const res = await fetch(API_URL, {method: 'POST', body}).then(q => q.ok ? q.json() : null).catch(() => null);
    setOffline(!res);
    return res;
}

const setOffline = value => {
    if (offline === value) return;
    offline = value;
    [createButton, joinButton, nextButton].forEach(q => q.disabled = offline);
    createButton.textContent = offline ? S.offline : S.create;
    codeField.classList.toggle('hidden', offline);
    if (state) setRoom();
}

window.onoffline = () => setOffline(true);
window.ononline = () => send('state');

const toAct = async (action, data) => {
    const from = room;
    const res = await send(action, data);
    if (from !== room) return; // уже вышли или вошли в другую комнату

    if (res?.error) toMain(S.errors[res.error]);
    else if (res) setState(res);
}

// Вне комнаты сервер спрашиваем, только пока ждём возвращения связи
const poll = async () => {
    if (!document.hidden) {
        if (state) await toAct('state');
        else if (offline) await send('state');
    }
    setTimeout(poll, POLL);
}

// Страницы

const showPage = page => [mainPage, roomPage, puzzlePage].forEach(q => q.classList.toggle('hidden', q !== page));

const toMain = (error = '') => {
    codeInput.value = room;
    errorText.textContent = error;
    room = '';
    state = null;
    puzzle = null;
    toClose();
    closeDraft();
    closeTip();
    closeModal();
    showPage(mainPage);
    setWakeLock();
}

const setState = res => {
    if (state && res.v < state.v) return; // ответ обогнали
    if (res.players[res.me].gone) return toMain(S.errors.out);
    deadline = res.left === null ? null : Date.now() + res.left * 1000;
    if (state?.v === res.v) return;

    const wasMyTurn = isMyTurn();
    const changed = state?.phase !== res.phase || state.round !== res.round;
    const played = state?.card !== res.card;
    state = res;
    room = res.id;
    puzzle = null;
    history.replaceState(null, '', '#' + room);

    if (changed || played) tab = state.table.length || state.card ? 'table' : 'hand';
    if (changed || state.paused) toClose();
    if (changed) {
        scrollTo(0, 0);
        // Записанное сохранено, а время идёт
        if (isMyTurn() && state.phase !== 'clue' || state.phase === 'end') closeDraft();
        if (state.phase === 'score') saveRound();
    }
    if (isMyTurn() && (changed || !wasMyTurn)) toSignal();
    showPage(roomPage);
    setRoom();
    setTimer();
    setWakeLock();
}

const isMyTurn = () => {
    if (!state || state.paused) return false;
    const {phase, me, leader, players} = state;
    if (phase === 'clue') return me === leader;
    return (phase === 'play' || phase === 'vote') && me !== leader && !players[me].done && !players[me].wait;
}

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
    soundButton.querySelector('use').setAttribute('href', `sprite.svg#${mute ? 'mute' : 'sound'}`);
}

// Экран не гаснет, пока идёт игра. Свернули приложение — браузер снимает запрет сам

let wakeLock = null;

const setWakeLock = () => {
    if (state && state.phase !== 'end' && !document.hidden) {
        wakeLock ||= navigator.wakeLock?.request('screen').catch(() => null);
    } else {
        wakeLock?.then(q => q?.release());
        wakeLock = null;
    }
}

document.onvisibilitychange = setWakeLock;

// Раунд, где угадали не все, становится задачкой
const saveRound = () => {
    const {players, leader, table, clue, note} = state;
    const {right, voters} = getResult();
    const card = players[leader].card;
    if (!right || right === voters || rounds.some(q => q.clue === clue && q.cards[0] === card)) return;

    const cards = [card, ...table.filter(q => q !== card)];
    rounds.push({cards, clue, note: note || S.savedNote(players[leader].name, right, voters)});
    save('rounds', rounds);
}

const setTimer = () => {
    const left = deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : '';
    timerText.textContent = left;
    timerText.className = left !== '' && left <= 10 && isMyTurn() ? 'red' : 'yellow';
}

const getStatus = () => {
    const {phase, players, leader, me} = state;
    const name = players[leader]?.name;
    if (phase === 'lobby') {
        const need = state.min - players.length;
        return need > 0 ? S.needPlayers(need) : me !== state.host ? S.waitStart(players[state.host].name) : S.canStart;
    }
    if (state.paused) return S.paused(state.min - players.filter(q => !q.gone).length);
    if (players[me].wait) return S.late;
    if (phase === 'score') {
        const {right, voters} = getResult();
        return !right ? S.score.none : right === voters ? S.score.all : S.score.some(right, voters);
    }
    if (phase === 'end') return '';
    if (me === leader) return S.leader;
    if (phase === 'clue') return S.waitClue(name);
    if (players[me].done) return S.wait;
    return phase === 'play' ? S.yourPlay : S.yourVote(name);
}

// Под статусом: что делать ведущему или как вернуться после паузы, а в итогах раунда — объяснение ведущего
const getHint = () => {
    const {phase, paused, players, leader, me, note} = state;
    if (paused) return S.toReturn(room);
    if (phase === 'score') return note && `${players[leader].name}: ${note}`;
    if (me !== leader || phase === 'lobby' || phase === 'end') return '';
    return phase === 'clue' ? S.yourClue : S.wait;
}

// Кнопка внизу. Пусто — нажимать нечего
const getNextText = () => {
    const {phase, paused, players, me, host, min} = state;
    if (phase === 'lobby') return me === host && players.length >= min ? S.start : '';
    if (phase === 'end') return S.again;
    if (paused) return S.finish;
    return phase === 'score' && !players[me].done ? S.ready : '';
}

// Сервер держит подложенную карту в руке до голосования, а игрок видит её уже на столе
const getHand = () => state.hand.filter(q => q !== state.card);

// Пока карты подкладывают, на столе видна только своя
const getCards = () => {
    if (puzzle) return puzzle.cards;
    if (tab === 'hand') return getHand();
    return state.phase === 'play' && state.card ? [state.card] : state.table;
}

// Чужие карты лежат рубашкой вверх
const getBacks = () => tab === 'table' && state.phase === 'play' ? state.players.filter((q, i) => q.done && i !== state.me) : [];

const setRoom = () => {
    const {phase, players, me} = state;
    const inLobby = phase === 'lobby';
    const inEnd = phase === 'end';

    roundText.textContent = inLobby || inEnd ? S.title : `${S.round} ${state.round}`;
    headText.textContent = inLobby ? room : inEnd ? S.end : state.clue;
    copyButton.classList.toggle('hidden', !inLobby);
    statusText.textContent = offline ? S.offline : getStatus();
    statusText.classList.toggle('red', offline);
    hintText.textContent = getHint();

    lobby.classList.toggle('hidden', !inLobby);
    if (inLobby) qrBox.innerHTML = qrHtml(location.href);
    settings.classList.toggle('hidden', me !== state.host);

    deal.classList.toggle('hidden', inLobby || inEnd);
    setCards();
    setGive();

    const order = [...players.keys()];
    if (inEnd) order.sort((a, b) => players[b].score - players[a].score);
    playersList.className = inEnd ? 'places' : '';
    playersList.innerHTML = order.map(playerHtml).join('');

    nextButton.classList.toggle('red', state.paused);
    nextButton.textContent = getNextText();
}

const setCards = () => {
    tabButtons.forEach(q => q.classList.toggle('selected', q.id === tab));
    cardsGrid.innerHTML = [
        ...getCards().map(tab === 'table' ? tableCardHtml : handCardHtml),
        ...getBacks().map(() => '<div class="back"></div>')
    ].join('') || `<small>${S.noCards}</small>`;
}

tabButtons.forEach(q => q.onclick = () => {
    tab = q.id;
    setCards();
});

// Карта крупно

// Что можно сделать картой — надпись на ней. Пусто — карту можно только рассмотреть
const getMove = card => {
    if (puzzle) return puzzle.chosen ? '' : S.solve;
    const {phase, paused, players, me, leader, table} = state;
    const inHand = getHand().includes(card);
    if (paused || players[me].wait) return '';
    if (phase === 'clue' && me === leader && inHand) return S.toClue;
    if (phase === 'play' && me !== leader && inHand) return S.toPlay;
    if (phase === 'vote' && me !== leader && table.includes(card) && card !== state.card) return S.toVote;
    return '';
}

// Ведущий может поправить объяснение к своей карте, пока остальные думают
const canExplain = card => !puzzle && state.me === state.leader && card === state.card;

const toOpen = card => {
    const move = getMove(card);
    const canWrite = !puzzle && (tab === 'hand' || canExplain(card));
    bigCard = card;
    bigImage.src = cardUrl(card);
    setDrag(0, 0);
    stamp.textContent = move;
    chooseButton.title = move;
    // Ведущий загадывает там же, где записывают ассоциацию, поэтому ему хватает карандаша
    chooseButton.classList.toggle('hidden', !move || state?.phase === 'clue');
    toDraftButton.classList.toggle('hidden', !canWrite);
    // Ведущий не угадывает: на чужих картах вместо кнопки надпись
    noMoveText.textContent = !canWrite && state?.phase === 'vote' && state.me === state.leader ? S.othersVote : '';
    big.classList.remove('hidden');
}

const toClose = () => {
    dragX = null;
    big.classList.add('hidden');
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
    if (x && Math.sign(x) !== Math.sign(shift)) underImage.src = cardUrl(getNext(x < 0 ? 1 : -1));
    shift = x;
    lift = y;
    bigImage.style.transform = dragCss(x, y);
    underImage.classList.toggle('hidden', !x);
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
    if (!draftForm.classList.contains('hidden')) {
        if (e.key === 'Escape') toReject();
        return; // остальные клавиши — текст
    }
    if (big.classList.contains('hidden')) return;
    if (e.key === 'Escape') toClose();
    if (e.key === 'ArrowLeft') toFlip(-1);
    if (e.key === 'ArrowRight') toFlip(1);
}

closeButton.onclick = toClose;

const toChoose = () => {
    if (state?.phase === 'clue') return toDraft();
    toClose();
    puzzle ? toSolve(bigCard) : toAct(state.phase, {card: bigCard});
}

chooseButton.onclick = toChoose;

// Ассоциация к карте. Сохраняется, пока её пишут: экран может закрыться сам, когда подойдёт ход

const toDraft = () => {
    oldDraft = drafts[bigCard];
    const {clue = '', note = ''} = oldDraft || {};
    draftImage.src = cardUrl(bigCard);
    clueInput.value = clue;
    clueInput.disabled = canExplain(bigCard); // её уже видят все
    noteInput.value = note;
    draftForm.classList.remove('hidden');
    setHeights();
    setGive();
}

// Пока ассоциацию пишут, карта может уйти на стол
const setGive = () => {
    const planned = bigCard === state.plan;
    giveButton.classList.toggle('hidden', !getHand().includes(bigCard));
    giveButton.textContent = planned ? S.toUnplan : S.toClue;
    giveButton.disabled = !planned && !clueInput.value.trim();
}

const closeDraft = () => draftForm.classList.add('hidden');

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

// Не ведущий загадывает заранее: сервер придержит карту до его очереди
const toGive = draft => toAct('clue', {card: bigCard, ...draft});

saveButton.onclick = () => {
    closeDraft();
    setCards();
    if (bigCard === state.plan) toGive(drafts[bigCard]);
    if (canExplain(bigCard)) toAct('note', drafts[bigCard]);
}

draftForm.onsubmit = e => {
    e.preventDefault();
    closeDraft();
    toClose();
    toGive(bigCard === state.plan ? {} : drafts[bigCard]); // без ассоциации — передумал
}

// Задачки

// Первая нерешённая задачка, начиная с номера from. Пропущенные ещё вернутся по кругу
const toPuzzle = from => {
    const all = getPuzzles();
    const index = all.map((_, i) => (from + i) % all.length).find(i => answers[i] == null);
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

const shuffle = cards => cards.map(q => [Math.random(), q]).sort(([a], [b]) => a - b).map(q => q[1]);

const toSolve = card => {
    puzzle.chosen = card;
    answers[puzzle.index] = card === puzzle.right;
    save('answers', answers);
    setPuzzle();
}

const setPuzzle = () => {
    const {cards, clue, note, chosen, right} = puzzle;

    puzzleScore.textContent = `${answers.filter(Boolean).length} / ${answers.filter(q => q != null).length}`;
    puzzleClue.textContent = clue || S.end;
    puzzleStatus.textContent = !clue ? S.solvedAll : !chosen ? S.guess : chosen === right ? S.right : S.wrong;
    puzzleCards.innerHTML = cards.map(puzzleCardHtml).join('');
    puzzleNote.textContent = chosen ? note : '';
    puzzleSkipButton.classList.toggle('active', !!chosen);
    puzzleRestartButton.classList.toggle('hidden', !!clue);
}

toPuzzlesButton.onclick = () => toPuzzle(0);

puzzleSkipButton.onclick = puzzleRestartButton.onclick = () => {
    if (puzzle.clue) return toPuzzle(puzzle.index + 1);
    answers = [];
    save('answers', answers);
    toPuzzle(0);
}

puzzleExitButton.onclick = () => toMain();

// Кнопки

const toEnter = (action, code, data) => {
    localStorage.setItem('name', nameInput.value);
    room = code;
    toAct(action, data);
}

joinForm.onsubmit = e => {
    e.preventDefault();
    codeInput.value ? toEnter('join', codeInput.value) : codeInput.focus();
}

createButton.onclick = () => nameInput.reportValidity() && toEnter('create', '', {cards: CARDS});

// Настройки игры хранятся на телефоне создателя и уходят на сервер один раз, вместе с её началом
const getSettings = () => {
    const res = {};
    settingInputs.forEach(q => res[q.id] = q.value = Math.max(q.min, Math.min(q.max, q.value)));
    save('settings', res);
    return res;
}

settings.onchange = getSettings;

nextButton.onclick = () => {
    if (state.paused) return toAct('finish');
    if (state.phase === 'lobby') return toAct('start', getSettings());
    toAct(state.phase === 'end' ? 'again' : 'ready');
}

// Галочка на секунду вместо значка: код скопирован
copyButton.onclick = () => navigator.clipboard.writeText(room).then(() => {
    const icon = copyButton.querySelector('use');
    icon.setAttribute('href', 'sprite.svg#done');
    setTimeout(() => icon.setAttribute('href', 'sprite.svg#copy'), 1000);
}, () => {});

inviteButton.onclick = () => navigator.share
    ? navigator.share({title: S.title, url: location.href}).catch(() => {})
    : navigator.clipboard.writeText(location.href);

// Вернуться можно по тому же коду: он остаётся в поле
const toExit = () => {
    send('leave');
    toMain();
    history.replaceState(null, '', location.pathname);
}

exitButton.onclick = () => state.phase === 'lobby' || state.phase === 'end'
    ? toExit()
    : showModal(S.exitQuestion, toExit, S.exitNote(room));

const toKick = player => {
    const target = state.players[player].name;
    showModal(S.kickQuestion(target), () => toAct('kick', {player, target}));
}

soundButton.onclick = () => {
    setMute(!mute);
    toSignal();
}

// Правила

const closeTip = () => tip.classList.remove('open');

helpButton.onclick = () => tip.classList.add('open');
closeTipButton.onclick = closeTip;
tip.onclick = e => e.target === tip && closeTip();

// Вопрос «Да / Нет»

const showModal = (text, action, note = '') => {
    modalText.textContent = text;
    modalNote.textContent = note;
    modalYes.onclick = () => {
        closeModal();
        action();
    }
    modal.classList.remove('hidden');
    modalYes.focus(); // Enter — «Да»
}

const closeModal = () => modal.classList.add('hidden');

modalNo.onclick = closeModal;
modal.onclick = e => e.target === modal && closeModal();

window.onhashchange = () => location.reload();

// Запуск

(function () {
    setLanguage();
    key = localStorage.getItem('key');
    if (!key) {
        key = crypto.getRandomValues(new Uint32Array(4)).join('-');
        localStorage.setItem('key', key);
    }
    nameInput.value = localStorage.getItem('name') || '';
    if (localStorage.getItem('deck') !== String(DECK)) {
        localStorage.setItem('deck', DECK);
        ['rounds', 'answers', 'drafts'].forEach(q => localStorage.removeItem(q));
    }
    setMute(!!localStorage.getItem('mute'));
    rounds = load('rounds', []);
    answers = load('answers', []);
    drafts = load('drafts', {});
    Object.entries(load('settings', {})).forEach(([id, value]) => $(id).value = value);

    room = location.hash.slice(1);
    // По ссылке друга комната откроется, только если игрок уже в ней, иначе — вход с готовым кодом
    const entered = send('state'); // без кода это просто проверка связи
    if (room) entered.then(res => res && !res.error ? setState(res) : toMain());
    else toMain();

    setInterval(setTimer, 500);
    poll();
})();
