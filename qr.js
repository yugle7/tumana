// QR-код адреса комнаты: версия 3, уровень L, маска 0. Помещается 53 байта, на свой сайт хватает
const qrHtml = text => {
    const N = 29;
    const DATA = 55;
    const EC = 15;
    const bytes = [...new TextEncoder().encode(text)];
    if (bytes.length > 53) return '';

    // Данные: режим «байты», длина, текст, конец, заполнение
    const bits = [4, ...[bytes.length >> 4, bytes.length & 15], ...bytes.flatMap(q => [q >> 4, q & 15]), 0];
    const data = [];
    for (let i = 0; i < bits.length; i += 2) data.push(bits[i] << 4 | bits[i + 1]);
    for (let pad = 236; data.length < DATA; pad ^= 236 ^ 17) data.push(pad);

    // Коды Рида — Соломона
    const multiply = (a, b) => {
        let res = 0;
        for (let i = 7; i >= 0; i--) res = res << 1 ^ (res >> 7) * 285 ^ (b >> i & 1) * a;
        return res;
    }
    let generator = [1];
    for (let i = 0, root = 1; i < EC; i++, root = multiply(root, 2)) {
        generator = [...generator, 0].map((q, j) => q ^ (j ? multiply(generator[j - 1], root) : 0));
    }
    const rest = [...data, ...Array(EC).fill(0)];
    for (let i = 0; i < DATA; i++) {
        const factor = rest[i];
        generator.forEach((q, j) => rest[i + j] ^= multiply(q, factor));
    }
    const code = [...data, ...rest.slice(DATA)];

    // Служебные узоры
    const grid = Array.from({length: N}, () => Array(N).fill(null));
    const set = (x, y, value) => {
        if (grid[y]?.[x] !== undefined) grid[y][x] = +value;
    }
    for (let i = 8; i < N - 8; i++) {
        set(i, 6, i % 2 === 0);
        set(6, i, i % 2 === 0);
    }
    [[3, 3], [N - 4, 3], [3, N - 4]].forEach(([x, y]) => {
        for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
            const ring = Math.max(Math.abs(i), Math.abs(j));
            set(x + i, y + j, ring !== 2 && ring !== 4);
        }
    });
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
        set(N - 7 + i, N - 7 + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
    }
    [...'111011111000100'].reverse().forEach((q, i) => {
        if (i < 8) {
            set(8, i < 6 ? i : i + 1, q);
            set(N - 1 - i, 8, q);
        } else {
            set(i === 8 ? 7 : 14 - i, 8, q);
            set(8, N - 15 + i, q);
        }
    });
    set(8, N - 8, 1);

    // Данные змейкой снизу вверх и обратно, парами столбцов
    let i = 0;
    for (let right = N - 1, up = true; right > 0; right -= 2, up = !up) {
        if (right === 6) right = 5;
        for (let step = 0; step < N; step++) for (const x of [right, right - 1]) {
            const y = up ? N - 1 - step : step;
            if (grid[y][x] !== null) continue;
            const bit = code[i >> 3] >> 7 - (i & 7) & 1;
            grid[y][x] = bit ^ (x + y + 1) % 2;
            i++;
        }
    }

    const path = grid.flatMap((row, y) => row.map((q, x) => q ? `M${x} ${y}h1v1h-1z` : '')).join('');
    return `<svg viewBox="0 0 ${N} ${N}" shape-rendering="crispEdges"><path d="${path}"/></svg>`;
}
