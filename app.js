// ================================================================
// ===== 六爻核心数据 =====
// ================================================================

const BA_GUA = ['坤', '震', '坎', '兑', '艮', '离', '巽', '乾'];
const SIXTY_FOUR_GUA = {
    '乾': { '乾': '乾为天', '兑': '天泽履', '离': '天火同人', '震': '天雷无妄', '巽': '天风姤', '坎': '天水讼', '艮': '天山遁',
        '坤': '天地否' },
    '兑': { '乾': '泽天夬', '兑': '兑为泽', '离': '泽火革', '震': '泽雷随', '巽': '泽风大过', '坎': '泽水困', '艮': '泽山咸',
        '坤': '泽地萃' },
    '离': { '乾': '火天大有', '兑': '火泽睽', '离': '离为火', '震': '火雷噬嗑', '巽': '火风鼎', '坎': '火水未济', '艮': '火山旅',
        '坤': '火地晋' },
    '震': { '乾': '雷天大壮', '兑': '雷泽归妹', '离': '雷火丰', '震': '震为雷', '巽': '雷风恒', '坎': '雷水解', '艮': '雷山小过',
        '坤': '雷地豫' },
    '巽': { '乾': '风天小畜', '兑': '风泽中孚', '离': '风火家人', '震': '风雷益', '巽': '巽为风', '坎': '风水涣', '艮': '风山渐',
        '坤': '风地观' },
    '坎': { '乾': '水天需', '兑': '水泽节', '离': '水火既济', '震': '水雷屯', '巽': '水风井', '坎': '坎为水', '艮': '水山蹇',
        '坤': '水地比' },
    '艮': { '乾': '山天大畜', '兑': '山泽损', '离': '山火贲', '震': '山雷颐', '巽': '山风蛊', '坎': '山水蒙', '艮': '艮为山',
        '坤': '山地剥' },
    '坤': { '乾': '地天泰', '兑': '地泽临', '离': '地火明夷', '震': '地雷复', '巽': '地风升', '坎': '地水师', '艮': '地山谦',
        '坤': '坤为地' }
};

const YAO_TYPES = {
    '老阳': { symbol: '━━━━━', dong: true, value: 1 },
    '少阳': { symbol: '━━━━━', dong: false, value: 1 },
    '少阴': { symbol: '━ ━', dong: false, value: 0 },
    '老阴': { symbol: '━ ━', dong: true, value: 0 }
};
const YAO_NAMES = ['初爻', '二爻', '三爻', '四爻', '五爻', '上爻'];

// ================================================================
// ===== 状态 =====
// ================================================================

const COIN_OBSERVATION_MS = 500;
const YAO_REVEAL_MS = 700;
const ANIMATION_GRACE_MS = 1000;
const COIN_IMAGE_TIMEOUT_MS = 25000;
const COIN_IMAGE_SOURCES = ['images/coin-front.png', 'images/coin-back.png'];

const coinImageUrls = [null, null];
let coinImageStatus = 'loading';
let coinImageAttempt = null;
let coinRenderer = null;
let coinRendererStatus = 'idle';
let displayedThreeResults = null;
let pendingElectronicResults = null;

let activeRound = null;
let latestCopy = null;
let castingFocus = null;
let state = {
    question: '',
    startedAt: null,
    legacySavedAt: null,
    mode: 'electronic',
    results: [],
    step: 0,
    phase: 'idle',
    history: [],
};

// ================================================================
// ===== DOM 引用 =====
// ================================================================

const $ = id => document.getElementById(id);
const qInput = $('questionInput');
const stepQ = $('stepQuestion');
const stepC = $('stepCasting');
const stepR = $('stepResult');
const castingHeading = $('castingHeading');
const resultHeading = $('resultHeading');
const stepDisplay = $('stepDisplay');
const coinContainer = $('coinContainer');
const wrapper1 = $('wrapper1');
const wrapper2 = $('wrapper2');
const wrapper3 = $('wrapper3');
const throwBtn = $('throwBtn');
const coinImageHint = $('coinImageHint');
const retryCoinImagesBtn = $('retryCoinImages');
const manualOpts = $('manualOptions');
const manualHint = $('manualHint');
const resultHint = $('resultHint');
const progressText = $('progressText');
const modeBadge = $('modeBadge');
const castingHint = $('castingHint');

const yaoEls = [];
for (let i = 1; i <= 6; i++) {
    yaoEls.push({
        line: $('yao' + i),
        status: $('status' + i),
        row: document.querySelector(`.yao-row[data-index="${i-1}"]`)
    });
}

// ================================================================
// ===== 工具 =====
// ================================================================

function showToast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('show'), 2600);
}

function openModal(id, initialFocus, opener = document.activeElement) {
    const dialog = $(id);
    if (!dialog.open) {
        dialog.returnFocusTo = opener;
        dialog.showModal();
        dialog.classList.add('open');
        initialFocus.focus();
    } else if (!dialog.contains(document.activeElement)) {
        initialFocus.focus();
    }
}

function closeModal(id, nextFocus) {
    const dialog = $(id);
    if (!dialog.open) return;
    dialog.classList.remove('open');
    dialog.close();
    const target = nextFocus ?? dialog.returnFocusTo;
    if (target?.isConnected && !target.disabled && !target.closest('.hidden')) {
        target.focus();
    }
    dialog.returnFocusTo = null;
}

function handleModalKeys(event) {
    if (event.key !== 'Tab') return;
    // The native modal makes the background inert. Wrap at either edge.
    const buttons = event.currentTarget.querySelectorAll('button:not(:disabled)');
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
    }
}

function secureRandom() {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] / 4294967295;
}

function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

// ================================================================
// ===== 核心六爻 =====
// ================================================================

function getYaoType(c1, c2, c3) {
    const yang = (c1 ? 1 : 0) + (c2 ? 1 : 0) + (c3 ? 1 : 0);
    if (yang === 3) return '老阳';
    if (yang === 2) return '少阴';
    if (yang === 1) return '少阳';
    return '老阴';
}

function getRandomCoins() {
    return [secureRandom() > 0.5, secureRandom() > 0.5, secureRandom() > 0.5];
}

function getBenGua(types) {
    const xia = types.slice(0, 3).map(t => YAO_TYPES[t].value);
    const shang = types.slice(3, 6).map(t => YAO_TYPES[t].value);
    const xiaNum = xia[2] * 4 + xia[1] * 2 + xia[0];
    const shangNum = shang[2] * 4 + shang[1] * 2 + shang[0];
    const xiaGua = BA_GUA[xiaNum];
    const shangGua = BA_GUA[shangNum];
    return { shangGua, xiaGua, name: SIXTY_FOUR_GUA[shangGua]?.[xiaGua] || '未知卦' };
}

function getBianGua(types) {
    const newTypes = types.map(t => {
        if (t === '老阳') return '少阴';
        if (t === '老阴') return '少阳';
        return t;
    });
    return getBenGua(newTypes);
}

function getDongYao(types) {
    const pos = [];
    types.forEach((t, i) => { if (YAO_TYPES[t].dong) pos.push(i + 1); });
    return pos;
}

function captureCastingTime() {
    const now = new Date();
    return {
        iso: now.toISOString(),
        utcOffsetMinutes: -now.getTimezoneOffset(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || null,
    };
}

function describeCastingTime(startedAt, legacySavedAt) {
    if (typeof startedAt?.iso === 'string' && Number.isInteger(startedAt.utcOffsetMinutes)) {
        const { iso, utcOffsetMinutes, timeZone } = startedAt;
        const timestamp = Date.parse(iso);
        if (Number.isFinite(timestamp) && new Date(timestamp).toISOString() === iso &&
            Math.abs(utcOffsetMinutes) < 24 * 60) {
            // Use the offset captured at the start, even when restored in another zone.
            const local = new Date(timestamp + utcOffsetMinutes * 60000);
            if (Number.isFinite(local.getTime())) {
                const offset = Math.abs(utcOffsetMinutes);
                const hours = String(Math.floor(offset / 60)).padStart(2, '0');
                const minutes = String(offset % 60).padStart(2, '0');
                const zone = typeof timeZone === 'string' && timeZone ? `${timeZone}，` : '';
                const localText = local.toISOString().split('.')[0].replace('T', ' ');
                return `起卦时间：${localText}（${zone}UTC${utcOffsetMinutes < 0 ? '-' : '+'}${hours}:${minutes}）`;
            }
        }
    }

    const missing = '原始起卦时间未记录';
    return typeof legacySavedAt === 'string' && legacySavedAt.trim()
        ? `${missing}。历史记录时间：${legacySavedAt}（时区未记录）`
        : missing;
}

function generateResultText(question, benGua, bianGua, dongPos, types, startedAt, legacySavedAt) {
    const lines = types.map((t, i) => {
        const sym = YAO_TYPES[t].symbol;
        const isDong = YAO_TYPES[t].dong;
        return `${YAO_NAMES[i]}：${sym}${isDong ? '  ✦ 动爻' : ''}`;
    }).reverse().join('\n');

    let text = `【六爻起卦记录】\n\n问题：${question}\n${describeCastingTime(startedAt, legacySavedAt)}\n\n`;
    text += `本卦：${benGua.name}（${benGua.shangGua}上${benGua.xiaGua}下）\n`;
    if (dongPos.length > 0) {
        text += `变卦：${bianGua.name}（${bianGua.shangGua}上${bianGua.xiaGua}下）\n`;
        text += `动爻：${dongPos.map(p => `第${p}爻`).join('、')}\n\n`;
    } else {
        text += `变卦：无（静卦）\n动爻：无\n\n`;
    }
    text += `【爻位详情】\n${lines}\n\n`;
    text += `【请解读】请根据以上卦象，针对我的问题进行详细解读。`;
    return text;
}

// ================================================================
// ===== 历史记录 =====
// ================================================================

function loadHistory() {
    try {
        const d = localStorage.getItem('liuyaoHistory');
        state.history = d ? JSON.parse(d) : [];
    } catch { state.history = []; }
}

function saveHistory(question, benGua, bianGua, dongPos, types) {
    const entry = {
        id: Date.now(),
        time: new Date().toLocaleString('zh-CN', { hour12: false }),
        startedAt: state.startedAt,
        schemaVersion: 1,
        najiaProfileId,
        question: question,
        benGua: benGua.name,
        bianGua: dongPos.length > 0 ? bianGua.name : '静卦',
        dongYao: dongPos.map(p => `第${p}爻`).join('、') || '无',
        guaXiang: `${benGua.shangGua}↑${benGua.xiaGua}↓`,
        types: types,
    };
    const history = [entry, ...state.history].slice(0, 30);
    try {
        localStorage.setItem('liuyaoHistory', JSON.stringify(history));
    } catch {
        return false;
    }
    state.history = history;
    return true;
}

function openHistoryModal(opener) {
    const list = $('historyList');
    const dialog = $('historyModal');
    list.replaceChildren();
    if (state.history.length === 0) {
        list.innerHTML = '<div class="history-empty">暂无起卦记录</div>';
    }

    state.history.forEach(item => {
        const ben = getBenGua(item.types);
        const dong = getDongYao(item.types);
        const bian = dong.length > 0 ? getBianGua(item.types).name : '静卦';
        const row = document.createElement('div');
        row.className = 'history-row';

        const restoreButton = document.createElement('button');
        restoreButton.type = 'button';
        restoreButton.className = 'history-item';
        restoreButton.addEventListener('click', () => restoreHistory(item.id));
        const details = [
            ['h-time', describeCastingTime(item.startedAt, item.time)],
            ['h-question', item.question],
            ['h-gua', `${ben.name} → ${bian} ｜ 动爻：${dong.map(p => `第${p}爻`).join('、') || '无'}`],
        ];
        details.forEach(([className, text]) => {
            const detail = document.createElement('span');
            detail.className = className;
            detail.textContent = text;
            restoreButton.appendChild(detail);
        });

        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.className = 'h-del';
        deleteButton.setAttribute('aria-label', `删除记录：${item.question}`);
        deleteButton.textContent = '✕';
        deleteButton.addEventListener('click', () => deleteHistory(item.id));
        row.append(restoreButton, deleteButton);
        list.appendChild(row);
    });
    openModal('historyModal', list.querySelector('.history-item') ?? dialog.querySelector('.close-btn'), opener);
}

function restoreHistory(id) {
    const entry = state.history.find(h => h.id === id);
    if (!entry) return;
    const types = entry.types;
    const benGua = getBenGua(types);
    const dongPos = getDongYao(types);
    const bianGua = dongPos.length > 0 ? getBianGua(types) : benGua;

    cancelRound();
    pendingElectronicResults = null;
    // ---- 恢复 state，让复制功能正常工作 ----
    state.results = types.slice(); // 拷贝一份
    state.question = entry.question;
    state.startedAt = entry.startedAt ?? null;
    state.legacySavedAt = entry.time ?? null;
    state.step = 6;
    setCastingPhase('complete');

    showResultWithData(entry.question, types, benGua, bianGua, dongPos, entry);
    closeModal('historyModal', resultHeading);
    showToast('📜 已恢复历史卦象');
}

function deleteHistory(id) {
    state.history = state.history.filter(h => h.id !== id);
    localStorage.setItem('liuyaoHistory', JSON.stringify(state.history));
    openHistoryModal();
}

function clearAllHistory() {
    if (confirm('确定要清空所有历史记录吗？')) {
        state.history = [];
        localStorage.removeItem('liuyaoHistory');
        openHistoryModal();
        showToast('🗑 已清空');
    }
}

// ================================================================
// ===== 铜钱渲染 =====
// ================================================================

function updateCoinImageControls() {
    const electronic = state.mode === 'electronic';
    const idle = state.phase === 'idle';
    const preparingThree = coinRendererStatus === 'loading';
    const loading = preparingThree || coinImageStatus === 'loading';
    const ready = !preparingThree && (coinRenderer !== null || coinImageStatus === 'ready');

    throwBtn.disabled = !electronic || stepC.classList.contains('hidden') || !idle || !ready;
    if (idle) {
        throwBtn.textContent = ready ? '🔄 抛铜钱' :
            loading ? '铜钱准备中…' : '🔄 抛铜钱';
    }
    coinImageHint.classList.toggle('hidden', !electronic || ready);
    const hideRetry = !electronic || ready || loading;
    if (hideRetry && document.activeElement === retryCoinImagesBtn && !stepC.classList.contains('hidden')) {
        castingHeading.focus({ preventScroll: true });
    }
    retryCoinImagesBtn.classList.toggle('hidden', hideRetry);
    const message = preparingThree && coinImageStatus !== 'loading' ? '正在准备三维铜钱…' : {
        loading: '正在准备铜钱图片…',
        ready: '',
        failed: '铜钱图片加载失败。你可以重试或切换至手动起卦。',
        timeout: '铜钱图片加载超时。你可以重试或切换至手动起卦。',
    }[coinImageStatus];
    if (coinImageHint.textContent !== message) coinImageHint.textContent = message;
}

async function loadCoinImage(source, signal, retry) {
    const response = await fetch(source, {
        signal,
        mode: 'no-cors',
        credentials: 'include',
        cache: retry ? 'reload' : 'default',
    });
    if (!response.ok) throw new Error('Coin image request failed');

    const blob = await response.blob();
    if (signal.aborted) throw signal.reason;
    const url = URL.createObjectURL(blob);
    const image = new Image();
    let abort;
    try {
        await new Promise((resolve, reject) => {
            abort = () => reject(signal.reason);
            signal.addEventListener('abort', abort, { once: true });
            image.onerror = () => reject(new Error('Coin image could not load'));
            image.onload = () => {
                if (typeof image.decode === 'function') image.decode().then(resolve, reject);
                else resolve();
            };
            image.src = url;
        });
        return url;
    } catch (error) {
        URL.revokeObjectURL(url);
        throw error;
    } finally {
        signal.removeEventListener('abort', abort);
        image.onload = image.onerror = null;
    }
}

async function prepareCoinImages() {
    if (coinImageAttempt || coinImageStatus === 'ready') return;
    const retry = coinImageStatus !== 'loading';
    const attempt = new AbortController();
    const { signal } = attempt;
    coinImageAttempt = attempt;
    coinImageStatus = 'loading';
    updateCoinImageControls();

    let timedOut = false;
    const timer = setTimeout(() => {
        timedOut = true;
        attempt.abort();
    }, COIN_IMAGE_TIMEOUT_MS);

    try {
        await Promise.all(COIN_IMAGE_SOURCES.map(async (source, i) => {
            if (coinImageUrls[i]) return;
            const url = await loadCoinImage(source, signal, retry);
            if (signal.aborted || coinImageAttempt !== attempt) {
                URL.revokeObjectURL(url);
                return;
            }
            coinImageUrls[i] = url;
        }));
        coinImageStatus = signal.aborted ? 'timeout' : 'ready';
    } catch {
        attempt.abort();
        coinImageStatus = timedOut ? 'timeout' : 'failed';
    } finally {
        clearTimeout(timer);
        coinImageAttempt = null;
        updateCoinImageControls();
    }
}

async function prepareCoinRenderer(retry = false) {
    if (coinRendererStatus === 'loading' || coinRenderer) return;
    if (!retry && window.matchMedia('(prefers-reduced-motion: reduce)').matches && coinImageStatus !== 'failed' &&
        coinImageStatus !== 'timeout') return;
    coinRendererStatus = 'loading';
    updateCoinImageControls();
    const preparation = new AbortController();
    const timer = setTimeout(() => {
        preparation.abort();
        coinRendererStatus = 'fallback';
        updateCoinImageControls();
    }, 8000);
    // A replacement canvas also permits retry after a context was permanently lost.
    const oldCanvas = $('coinCanvas');
    const canvas = oldCanvas.cloneNode();
    oldCanvas.replaceWith(canvas);
    try {
        const { createCoinRenderer } = await import('./coin-renderer.js');
        if (preparation.signal.aborted) return;
        const instance = await createCoinRenderer(canvas, preparation.signal, () => {
            if (coinRenderer === instance) disableCoinRenderer();
        });
        if (preparation.signal.aborted) {
            instance.dispose();
            return;
        }
        coinRenderer = instance;
        coinRendererStatus = 'ready';
        showReadyThree();
    } catch {
        if (!preparation.signal.aborted) coinRendererStatus = 'fallback';
    } finally {
        clearTimeout(timer);
        if (!preparation.signal.aborted) updateCoinImageControls();
    }
}

function showReadyThree() {
    if (!coinRenderer || state.mode !== 'electronic' || state.phase !== 'idle' ||
        stepC.classList.contains('hidden') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    coinContainer.dataset.renderer = 'three';
    try {
        coinRenderer.showReady();
    } catch {
        disableCoinRenderer();
    }
}

function hideThreeCoins() {
    coinRenderer?.hide();
    delete coinContainer.dataset.renderer;
    displayedThreeResults = null;
}

function disableCoinRenderer() {
    const results = displayedThreeResults;
    hideThreeCoins();
    coinRenderer?.dispose();
    coinRenderer = null;
    coinRendererStatus = 'fallback';
    if (results) renderCoins(results);
    updateCoinImageControls();
}

function createCoinElement(isYang, animated = false) {
    const coin = document.createElement('div');
    coin.className = 'coin-3d';

    // ---- 单个厚度层（实心铜色填充） ----
    const thickness = document.createElement('div');
    thickness.className = 'coin-thickness';
    // 横向渐变模拟侧面厚度，边缘更亮、中间微凹
    thickness.style.background = `
        radial-gradient(ellipse at 50% 50%, 
            #b08860 0%, 
            #c8a880 20%, 
            #9a7a5a 50%, 
            #7a5a3a 80%, 
            #5a4028 100%
        )
    `;
    thickness.style.boxShadow = 'inset 0 0 25px rgba(0,0,0,0.5)';
    thickness.style.transform = 'translateZ(-2px)';
    thickness.style.zIndex = '0';
    coin.appendChild(thickness);

    // 字面（正面）
    const front = document.createElement('div');
    front.className = 'coin-face front';
    front.style.backgroundImage = `url("${coinImageUrls[0]}")`;
    front.style.backgroundSize = "cover";
    front.style.backgroundPosition = "center";
    front.style.zIndex = '1';
    coin.appendChild(front);

    // 花面（背面）
    const back = document.createElement('div');
    back.className = 'coin-face back';
    back.style.backgroundImage = `url("${coinImageUrls[1]}")`;
    back.style.backgroundSize = "cover";
    back.style.backgroundPosition = "center";
    back.style.zIndex = '1';
    coin.appendChild(back);

    // 随机角度
    const finalAngle = isYang ? 180 : 0;
    const tiltRange = animated ? 10 : 8;
    const randomX = (Math.random() - 0.5) * tiltRange;
    const randomY = (Math.random() - 0.5) * tiltRange + finalAngle;
    const randomZ = (Math.random() - 0.5) * (animated ? 8 : 6);
    coin.style.setProperty('--final-x', randomX + 'deg');
    coin.style.setProperty('--final-y', randomY + 'deg');
    coin.style.setProperty('--final-z', randomZ + 'deg');
    coin.style.transform = `rotateX(${randomX}deg) rotateY(${randomY}deg) rotateZ(${randomZ}deg)`;

    return coin;
}

function renderCoins(results) {
    hideThreeCoins();
    [wrapper1, wrapper2, wrapper3].forEach((wrapper, i) => {
        if (coinImageStatus === 'ready') {
            wrapper.replaceChildren(createCoinElement(results[i]));
        } else {
            const face = document.createElement('div');
            face.className = 'coin-placeholder';
            face.textContent = results[i] ? '花' : '字';
            wrapper.replaceChildren(face);
        }
    });
}

function renderPlaceholder() {
    hideThreeCoins();
    [wrapper1, wrapper2, wrapper3].forEach(w => {
        w.innerHTML = `<div class="coin-placeholder">?</div>`;
    });
}

function throwCoinsAnimated(results) {
    return [wrapper1, wrapper2, wrapper3].flatMap((wrapper, i) => {
        const coin = createCoinElement(results[i], true);
        const throwClass = `throw-${i + 1}`;
        coin.classList.add(throwClass);
        wrapper.replaceChildren(coin);

        // Only this coin's own CSS throw counts, independent of animation events.
        const animation = coin.getAnimations?.().find(candidate =>
            candidate.animationName === `throwCoin${i + 1}` &&
            candidate.effect.target === coin && !candidate.effect.pseudoElement);
        if (animation) return [animation];

        // Without an active throw, the base transform already shows the final face.
        coin.classList.remove(throwClass);
        return [];
    });
}

// ================================================================
// ===== UI 交互 =====
// ================================================================

function setCastingPhase(phase) {
    const focused = document.activeElement;
    state.phase = phase;
    const locked = phase !== 'idle';
    manualOpts.querySelectorAll('.btn').forEach(button => { button.disabled = locked; });
    document.querySelectorAll('.mode-toggle .btn').forEach(button => { button.disabled = locked; });

    if (locked) throwBtn.textContent = {
        throwing: '⏳ 投掷中...',
        settling: '⏳ 观察铜钱...',
        revealing: state.step === 6 ? '✅ 已完成' : '⏳ 查看本次结果...',
        complete: '✅ 已完成',
    }[phase];
    updateCoinImageControls();

    if (locked && stepC.contains(focused) && focused.disabled) {
        castingFocus = focused;
        castingHeading.focus({ preventScroll: true });
    } else if (!locked) {
        if (document.activeElement === castingHeading && castingFocus && !castingFocus.disabled &&
            !castingFocus.closest('.hidden')) {
            castingFocus.focus();
        }
        castingFocus = null;
    }
}

function cancelRound() {
    const round = activeRound;
    if (!round) return;
    activeRound = null;
    clearTimeout(round.timer);
    round.controller?.abort();
    round.animations.forEach(animation => animation.cancel());
}

function afterRoundDelay(round, delay, callback) {
    clearTimeout(round.timer);
    round.timer = setTimeout(() => {
        if (activeRound === round) callback();
    }, delay);
}

function revealRound(round, results) {
    pendingElectronicResults = null;
    recordYao(getYaoType(...results));
    setCastingPhase('revealing');
    afterRoundDelay(round, YAO_REVEAL_MS, () => {
        activeRound = null;
        if (state.step === 6) {
            stepDisplay.textContent = '✅ 六次完成！';
            setCastingPhase('complete');
            showResult();
        } else {
            stepDisplay.innerHTML = `第 ${state.step + 1} 次 <span class="sub">（${YAO_NAMES[state.step]}）</span>`;
            setCastingPhase('idle');
        }
    });
}

function abortThrow(round) {
    if (activeRound !== round) return;
    cancelRound();
    renderPlaceholder();
    setCastingPhase('idle');
    showToast('⚠️ 本次投掷未完成，请重试');
}

function startCasting() {
    if (stepQ.classList.contains('hidden')) return;
    const q = qInput.value.trim();
    if (!q) { showToast('⚠️ 请先输入你想问的问题'); return; }
    resetResultView();
    state.question = q;
    state.startedAt = captureCastingTime();
    state.legacySavedAt = null;
    stepQ.classList.add('hidden');
    stepC.classList.remove('hidden');
    stepR.classList.add('hidden');
    resetCasting();
    castingHeading.focus();
    showToast('🪙 心念问题，每次点击抛一次');
}

function resetCasting() {
    cancelRound();
    pendingElectronicResults = null;
    state.results = [];
    state.step = 0;
    setCastingPhase('idle');

    yaoEls.forEach((el, i) => {
        el.line.textContent = '⚫';
        el.line.style.color = '';
        el.status.textContent = '待定';
        el.status.className = 'status';
        el.row.classList.remove('done');
    });

    renderPlaceholder();
    resultHint.textContent = '';
    progressText.textContent = '0 / 6';
    stepDisplay.innerHTML = `第 1 次 <span class="sub">（初爻）</span>`;

    manualOpts.querySelectorAll('.selected').forEach(b => b.classList.remove('selected'));
    switchMode(state.mode);
}

function switchMode(mode) {
    if (state.phase !== 'idle') return;
    state.mode = mode;
    coinContainer.dataset.mode = mode;
    if (mode === 'manual') {
        if (displayedThreeResults) renderCoins(displayedThreeResults);
        else hideThreeCoins();
    }
    document.querySelectorAll('.mode-toggle .btn').forEach(b => {
        const selected = b.dataset.mode === mode;
        b.classList.toggle('active', selected);
        b.setAttribute('aria-pressed', String(selected));
    });
    if (mode === 'electronic') {
        manualOpts.classList.add('hidden');
        manualHint.classList.add('hidden');
        throwBtn.classList.remove('hidden');
        modeBadge.textContent = '电子铜钱';
        castingHint.textContent = '心念问题，点击「抛铜钱」——每次只抛一次';
        showReadyThree();
    } else {
        manualOpts.classList.remove('hidden');
        manualHint.classList.remove('hidden');
        throwBtn.classList.add('hidden');
        modeBadge.textContent = '真实抛币';
        castingHint.textContent = '用三枚硬币抛六次，每次在下方选择结果';
    }
    updateCoinImageControls();
}

function finishElectronicThrow(round) {
    if (activeRound !== round || state.phase !== 'throwing') return;
    round.animations = [];
    setCastingPhase('settling');
    afterRoundDelay(round, COIN_OBSERVATION_MS, () => revealRound(round, round.results));
}

function playCssThrow(round) {
    if (activeRound !== round) return;
    hideThreeCoins();
    if (coinImageStatus !== 'ready') {
        abortThrow(round);
        return;
    }
    try {
        round.animations = throwCoinsAnimated(round.results);
        const finished = Promise.all(round.animations.map(animation => animation.finished));
        const deadline = Math.max(0, ...round.animations.map(animation =>
            animation.effect.getComputedTiming().endTime / Math.abs(animation.playbackRate)));

        // A missing completion or a stalled animation aborts instead of recording a coin midair.
        afterRoundDelay(round, Number.isFinite(deadline) ? deadline + ANIMATION_GRACE_MS : 0,
            () => abortThrow(round));
        finished.then(() => {
            if (activeRound !== round) return;
            coinRenderer?.rememberCss(round.results.map(isYang => isYang ? 'back' : 'front'));
            finishElectronicThrow(round);
        }, () => abortThrow(round));
    } catch {
        abortThrow(round);
    }
}

async function playThreeThrow(round, reduced) {
    const targets = round.results.map(isYang => isYang ? 'back' : 'front');
    displayedThreeResults = null;
    coinContainer.dataset.renderer = 'three';
    try {
        const shown = await coinRenderer.play(targets, reduced, round.controller.signal);
        if (activeRound !== round) return;
        if (shown.length !== targets.length || shown.some((face, i) => face !== targets[i])) {
            throw new Error('Final coin faces did not match');
        }
        displayedThreeResults = round.results;
        finishElectronicThrow(round);
    } catch (error) {
        if (activeRound !== round) return;
        if (error?.name !== 'CoinTrajectoryError') disableCoinRenderer();
        if (coinImageStatus === 'ready') showToast('已切换为备用铜钱动画');
        playCssThrow(round);
    }
}

function throwOnce() {
    if (throwBtn.disabled || state.mode !== 'electronic' ||
        state.phase !== 'idle' || stepC.classList.contains('hidden')) return;
    const round = activeRound = { animations: [], timer: null, controller: new AbortController() };
    setCastingPhase('throwing');
    resultHint.textContent = '';

    try {
        // A failed presentation can be retried with the same draw until this line is recorded or reset.
        round.results = pendingElectronicResults ??= getRandomCoins();
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (coinRenderer && (!reduced || coinImageStatus !== 'ready')) playThreeThrow(round, reduced);
        else playCssThrow(round);
    } catch {
        abortThrow(round);
    }
}

function manualSelect(yangCount) {
    if (state.mode !== 'manual' || state.phase !== 'idle' || stepC.classList.contains('hidden')) return;
    const map = { 3: 0, 2: 1, 1: 2, 0: 3 };
    const actualYang = map[yangCount];
    const results = [];
    for (let i = 0; i < 3; i++) results.push(i < actualYang);
    shuffleArray(results);

    document.querySelectorAll('.manual-options .btn').forEach(b => b.classList.remove('selected'));
    const btns = document.querySelectorAll('.manual-options .btn');
    const idxMap = { 3: 0, 2: 1, 1: 2, 0: 3 };
    btns[idxMap[yangCount]]?.classList.add('selected');

    const round = activeRound = { animations: [], timer: null };
    renderCoins(results);
    revealRound(round, results);
}

function renderYaoLine(element, yaoType) {
    const isDong = YAO_TYPES[yaoType].dong;
    const symbol = YAO_TYPES[yaoType].symbol;

    if (symbol === '━━━━━') {
        element.innerHTML = `<span class="yang-line${isDong ? ' dong-color' : ''}"></span>${isDong ? ' <span class="dong-mark">○</span>' : ''}`;
    } else {
        element.innerHTML =
            `<span class="yin-line${isDong ? ' dong-color' : ''}"></span><span class="yin-line${isDong ? ' dong-color' : ''}"></span>${isDong ? ' <span class="dong-mark">×</span>' : ''}`;
    }
}

function recordYao(yaoType) {
    state.results.push(yaoType);
    const el = yaoEls[state.step];

    renderYaoLine(el.line, yaoType);

    const isDong = YAO_TYPES[yaoType].dong;
    el.status.textContent = isDong ? '✦ 动爻' : '静爻';
    el.status.className = 'status' + (isDong ? ' dong' : '');
    const typeLabel = document.createElement('span');
    typeLabel.className = 'sr-only';
    typeLabel.textContent = `，${yaoType}`;
    el.status.appendChild(typeLabel);
    el.row.classList.add('done');

    state.step++;
    progressText.textContent = `${state.step} / 6`;
    resultHint.innerHTML = `第${state.step}次：<span class="gold">${yaoType}</span>${isDong ? ' ✦动爻' : ' 静爻'}`;
}

// ================================================================
// ===== 显示结果 =====
// ================================================================

const najiaProfileId = 'jingfang-najia-v1';
const najiaProfiles = new Map([[najiaProfileId, Object.freeze({
    staticId: 'jingfang-najia-static-v1',
    timeId: 'jingfang-najia-time-v1',
})]]);
let najiaResult = null;
let resultMode = 'simple';
let najiaRetryCount = 0;
const najiaModules = new Map();

function loadNajiaModule(path) {
    if (!najiaModules.has(path)) najiaModules.set(path, import(path));
    return najiaModules.get(path);
}

function retryNajiaModule(path) {
    // Browsers remember rejected ESM loads by URL for the document lifetime.
    najiaModules.set(path, import(path + '?retry=' + ++najiaRetryCount));
}

function resetResultView(record = null) {
    najiaResult = record;
    selectResultMode('simple');
    $('najiaChart').replaceChildren();
    $('copyNajiaButton').disabled = true;
}

function resultRecord(question, types, historyEntry) {
    const legacy = historyEntry !== null && !Object.hasOwn(historyEntry, 'schemaVersion') &&
        !Object.hasOwn(historyEntry, 'najiaProfileId');
    const profileId = legacy || historyEntry === null ? najiaProfileId : historyEntry.najiaProfileId;
    const profile = legacy || historyEntry === null || historyEntry.schemaVersion === 1
        ? najiaProfiles.get(profileId) : undefined;
    return {
        question, types: Object.freeze([...types]), legacy, profile, hasHistory: historyEntry !== null,
        simpleTime: describeCastingTime(state.startedAt, state.legacySavedAt),
        startedAt: state.startedAt && typeof state.startedAt === 'object'
            ? Object.freeze({ ...state.startedAt }) : state.startedAt,
        castingTime: describeCastingTime(state.startedAt, null),
    };
}

function selectResultMode(mode, moveFocus = false) {
    resultMode = mode;
    if (najiaResult) $('resultTime').textContent = najiaResult.simpleTime;
    latestCopy = null;
    $('manualCopy').classList.add('hidden');
    $('manualCopyText').value = '';
    for (const id of ['simple', 'najia']) {
        const selected = id === mode;
        const tab = $(id + 'ResultTab');
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
        $(id + 'Result').classList.toggle('hidden', !selected);
        if (selected && moveFocus) tab.focus();
    }
    const status = $('najiaStatus');
    status.textContent = '';
    status.classList.add('hidden');
    $('najiaRetry').classList.add('hidden');
    $('najiaRetry').onclick = null;
}

function showNajiaStatus(message, retryLabel, retry) {
    const status = $('najiaStatus');
    status.classList.toggle('hidden', !message);
    status.textContent = message;
    const button = $('najiaRetry');
    button.classList.toggle('hidden', !retry);
    button.textContent = retryLabel ?? '';
    button.onclick = retry ?? null;
}

function deriveNajiaBase(types) {
    const format = ({ name, shangGua, xiaGua }) => ({ name, upper: shangGua, lower: xiaGua });
    const movingPositions = getDongYao(types);
    return {
        base: format(getBenGua(types)),
        changed: movingPositions.length ? format(getBianGua(types)) : null,
        movingPositions,
    };
}

function showStaticFailure(record, message, retryPath) {
    if (najiaResult !== record || resultMode !== 'najia') return;
    const hasPanelFocus = $('najiaResult').contains(document.activeElement);
    selectResultMode('simple', hasPanelFocus || document.activeElement === $('najiaResultTab'));
    showNajiaStatus(message, '重试纳甲加载', retryPath ? () => {
        retryNajiaModule(retryPath);
        openNajiaResult(true);
    } : null);
}

function updateNajiaView(record) {
    if (najiaResult !== record || resultMode !== 'najia') return;
    const copy = $('copyNajiaButton');
    if (!record.chart) {
        $('najiaChart').replaceChildren();
        copy.disabled = true;
        showNajiaStatus('正在加载纳甲排盘…');
        return;
    }

    record.view = record.presentation.buildNajiaView(record, record.chart, record.time, record.zone);
    $('resultTime').textContent = record.view.castingTime;
    $('najiaChart').replaceChildren(record.presentation.renderNajia(record.view));
    copy.disabled = !record.time;
    const code = record.time?.error?.code;
    if (code === 'TIME_MODULE') {
        showNajiaStatus('', '重试时间加载', () => {
            $('najiaResultTab').focus();
            retryNajiaModule('./najia-time.mjs');
            record.time = null;
            loadNajiaTime(record);
        });
    } else if (code === 'CALENDAR_RESOURCE_UNAVAILABLE') {
        showNajiaStatus(record.hasHistory ? '重新加载页面后，可从历史恢复此卦并重试历法。'
            : '此卦未保存。重新打开页面前，可先复制当前静态排盘。',
            '重新加载页面', record.hasHistory ? () => location.reload() : null);
    } else {
        showNajiaStatus(record.time ? '' : '正在补充四柱及六神…');
    }
}

async function loadNajiaTime(record) {
    updateNajiaView(record);
    let timeModule;
    try {
        timeModule = await loadNajiaModule('./najia-time.mjs');
    } catch {
        record.time = { ok: false, error: { code: 'TIME_MODULE' } };
        updateNajiaView(record);
        return;
    }
    if (najiaResult !== record) return;
    try {
        record.time = await timeModule.computeNajiaTime(record.startedAt, { profileId: record.profile.timeId });
    } catch {
        record.time = { ok: false, error: { code: 'TIME_COMPUTATION' } };
    }
    if (najiaResult !== record) return;
    if (record.time.ok) {
        try {
            record.zone = timeModule.auditNajiaTimeZone(record.startedAt);
        } catch {
            record.zone = { status: 'unverified' };
        }
    }
    updateNajiaView(record);
}

async function openNajiaResult(moveFocus = false) {
    const record = najiaResult;
    if (!record || stepR.classList.contains('hidden')) return;
    if (resultMode !== 'najia') selectResultMode('najia', moveFocus);
    if (!record.profile) {
        showStaticFailure(record, '此记录的纳甲规则版本未知，可继续查看简易结果。');
        return;
    }
    updateNajiaView(record);
    if (record.chart || record.loadingStatic) return;

    record.loadingStatic = true;
    let path = './najia-result.mjs';
    try {
        record.presentation = await loadNajiaModule(path);
        if (najiaResult !== record) return;
        path = './najia-static.mjs';
        const engine = await loadNajiaModule(path);
        if (najiaResult !== record) return;
        path = null;
        const chart = engine.computeStaticNajia(record.types, deriveNajiaBase, { profileId: record.profile.staticId });
        if (!chart.ok) {
            showStaticFailure(record, '纳甲排盘无法使用此记录的原始爻型或规则版本，可继续查看简易结果。');
            return;
        }
        record.chart = chart;
    } catch {
        showStaticFailure(record, path ? '纳甲模块加载失败，可继续查看简易结果。'
            : '静态纳甲计算失败，可继续查看简易结果。', path);
        return;
    } finally {
        record.loadingStatic = false;
    }
    await loadNajiaTime(record);
}

function bindResultTabs() {
    $('simpleResultTab').addEventListener('click', () => selectResultMode('simple'));
    $('najiaResultTab').addEventListener('click', () => openNajiaResult());
    for (const id of ['simple', 'najia']) {
        $(id + 'ResultTab').addEventListener('keydown', event => {
            const direction = ['ArrowLeft', 'ArrowRight'].includes(event.key);
            if (!direction && !['Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            if (event.key === 'Home' || (direction && id === 'najia')) selectResultMode('simple', true);
            else openNajiaResult(true);
        });
    }
    $('copyNajiaButton').addEventListener('click', () => {
        const record = najiaResult;
        if (resultMode !== 'najia' || !record?.view || !record.time) return;
        copyResultText(record.presentation.formatNajiaText(record.view),
            () => najiaResult === record && resultMode === 'najia',
            () => showToast('📋 已复制完整纳甲排盘'));
    });
}

function showResult() {
    const types = state.results;
    if (types.length !== 6) return;
    const benGua = getBenGua(types);
    const dongPos = getDongYao(types);
    const bianGua = dongPos.length > 0 ? getBianGua(types) : benGua;
    showResultWithData(state.question, types, benGua, bianGua, dongPos);
    resultHeading.focus();
    if (saveHistory(state.question, benGua, bianGua, dongPos, types)) {
        najiaResult.hasHistory = true;
        showToast('🔮 卦象已生成！');
    } else {
        const warning = $('historySaveWarning');
        warning.classList.remove('hidden');
        showToast(warning.textContent);
    }
}

function showResultWithData(question, types, benGua, bianGua, dongPos, historyEntry = null) {
    resetResultView(resultRecord(question, types, historyEntry));
    hideThreeCoins();
    closeModal('aiModal');
    $('resultQuestion').textContent = question;
    $('resultTime').textContent = describeCastingTime(state.startedAt, state.legacySavedAt);
    $('historySaveWarning').classList.add('hidden');
    $('manualCopy').classList.add('hidden');
    $('manualCopyText').value = '';
    $('resultBenGua').textContent = benGua.name + `（${benGua.shangGua}↑${benGua.xiaGua}↓）`;
    $('resultBianGua').textContent = dongPos.length > 0 ? bianGua.name + `（${bianGua.shangGua}↑${bianGua.xiaGua}↓）` :
        '无（静卦）';
    $('resultDongYao').textContent = dongPos.length === 0 ? '无动爻' : dongPos.map(p => `第${p}爻`).join('、');
    $('resultGuaXiang').textContent = `${benGua.shangGua}上 ${benGua.xiaGua}下`;

    // ---- 结果页爻位详情（用CSS绘制横线，和记录区保持一致） ----
    let html = '';
    for (let i = 5; i >= 0; i--) {
        const t = types[i];
        const isDong = YAO_TYPES[t].dong;
        const symbol = YAO_TYPES[t].symbol;
        const lineColor = isDong ? '#c88a3c' : '#e8ddd0';

        let lineHtml;
        if (symbol === '━━━━━') {
            // 阳爻：一根长横线
            lineHtml = `<span aria-hidden="true" style="display:inline-block;width:72px;height:3px;background:${lineColor};border-radius:2px;"></span>`;
        } else {
            // 阴爻：两根短横线
            lineHtml = `
                <span aria-hidden="true" style="display:inline-block;width:32px;height:3px;background:${lineColor};border-radius:2px;"></span>
                <span aria-hidden="true" style="display:inline-block;width:32px;height:3px;background:${lineColor};border-radius:2px;margin-left:6px;"></span>
            `;
        }

        html += `
            <div class="row">
                <span class="label">${YAO_NAMES[i]}</span>
                ${lineHtml}
                ${isDong ? ' <span aria-hidden="true" class="dong-mark">✦</span>' : ''}
                <span class="sr-only">${t}，${isDong ? '动爻' : '静爻'}</span>
            </div>
        `;
    }
    $('resultYaoDetail').innerHTML = html;

    stepQ.classList.add('hidden');
    stepC.classList.add('hidden');
    stepR.classList.remove('hidden');
}

// ================================================================
// ===== 复制 + AI跳转 =====
// ================================================================

function copyWithExecCommand(text) {
    const previousFocus = document.activeElement;
    const field = document.createElement('textarea');
    field.value = text;
    field.readOnly = true;
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    try {
        field.select();
        field.setSelectionRange(0, field.value.length);
        return document.execCommand('copy') === true;
    } catch {
        return false;
    } finally {
        field.remove();
        if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    }
}

async function copyResult(opener) {
    const types = state.results;
    if (types.length !== 6 || stepR.classList.contains('hidden')) {
        showToast('⚠️ 卦象不完整');
        return;
    }
    const benGua = getBenGua(types);
    const dongPos = getDongYao(types);
    const bianGua = dongPos.length > 0 ? getBianGua(types) : benGua;
    const text = generateResultText(state.question, benGua, bianGua, dongPos, types,
        state.startedAt, state.legacySavedAt);

    await copyResultText(text, () => state.results === types, () => {
        showToast('📋 已复制！选择AI平台');
        openModal('aiModal', $('aiModal').querySelector('.platform-grid button'), opener);
    });
}

async function copyResultText(text, matchesResult, onSuccess) {
    const attempt = {};
    latestCopy = attempt;
    const isCurrent = () => latestCopy === attempt && matchesResult() && !stepR.classList.contains('hidden');
    let copied = false;
    try {
        if (typeof navigator.clipboard?.writeText === 'function') {
            await navigator.clipboard.writeText(text);
            copied = true;
        }
    } catch {
        // A denied or unavailable clipboard can still work through the browser fallback.
    }
    if (!isCurrent()) return;
    if (!copied) copied = copyWithExecCommand(text);

    if (copied) {
        $('manualCopy').classList.add('hidden');
        onSuccess();
    } else {
        closeModal('aiModal');
        const field = $('manualCopyText');
        field.value = text;
        $('manualCopy').classList.remove('hidden');
        field.focus();
        field.select();
        showToast('⚠️ 自动复制失败，请手动复制');
    }
}

function openAI(platform) {
    const urls = {
        chatgpt: 'https://chat.openai.com/',
        deepseek: 'https://chat.deepseek.com/',
        gemini: 'https://gemini.google.com/',
        claude: 'https://claude.ai/'
    };
    if (urls[platform]) {
        window.open(urls[platform], '_blank');
        showToast('🔗 已打开 ' + platform.charAt(0).toUpperCase() + platform.slice(1));
    }
}

// ================================================================
// ===== 重置全部 =====
// ================================================================

function resetAll() {
    closeModal('aiModal');
    resetResultView();
    state.question = '';
    state.startedAt = null;
    state.legacySavedAt = null;
    state.mode = 'electronic';
    stepQ.classList.remove('hidden');
    stepC.classList.add('hidden');
    stepR.classList.add('hidden');
    qInput.value = '';
    resetCasting();
    qInput.focus();
    showToast('↺ 已重置');
}

// ================================================================
// ===== 初始化 =====
// ================================================================

loadHistory();
document.addEventListener('DOMContentLoaded', function() {
    bindResultTabs();
    switchMode('electronic');
    renderPlaceholder();
    prepareCoinImages().then(() => {
        if (coinRendererStatus === 'idle' && coinImageStatus !== 'ready') prepareCoinRenderer();
    });
    prepareCoinRenderer();
    retryCoinImagesBtn.addEventListener('click', () => prepareCoinRenderer(true));
    document.querySelectorAll('dialog.modal-overlay').forEach(dialog => {
        dialog.addEventListener('cancel', event => {
            event.preventDefault();
            closeModal(dialog.id);
        });
        dialog.addEventListener('keydown', handleModalKeys);
    });
    qInput.addEventListener('keydown', function(e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') startCasting();
    });
});
