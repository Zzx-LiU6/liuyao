'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// 文王卦序（Unicode U+4DC0–U+4DFF）。每行是下卦、上卦、通行全名。
// 三画从下往上读，直接组成六画字串，不取生产代码的索引或卦名作为预期。
const trigram = {
    乾: '111', 坤: '000', 震: '100', 巽: '011',
    坎: '010', 离: '101', 艮: '001', 兑: '110',
};
const kingWen = [
    '乾乾 乾为天', '坤坤 坤为地', '震坎 水雷屯', '坎艮 山水蒙',
    '乾坎 水天需', '坎乾 天水讼', '坎坤 地水师', '坤坎 水地比',
    '乾巽 风天小畜', '兑乾 天泽履', '乾坤 地天泰', '坤乾 天地否',
    '离乾 天火同人', '乾离 火天大有', '艮坤 地山谦', '坤震 雷地豫',
    '震兑 泽雷随', '巽艮 山风蛊', '兑坤 地泽临', '坤巽 风地观',
    '震离 火雷噬嗑', '离艮 山火贲', '坤艮 山地剥', '震坤 地雷复',
    '震乾 天雷无妄', '乾艮 山天大畜', '震艮 山雷颐', '巽兑 泽风大过',
    '坎坎 坎为水', '离离 离为火', '艮兑 泽山咸', '巽震 雷风恒',
    '艮乾 天山遁', '乾震 雷天大壮', '坤离 火地晋', '离坤 地火明夷',
    '离巽 风火家人', '兑离 火泽睽', '艮坎 水山蹇', '坎震 雷水解',
    '兑艮 山泽损', '震巽 风雷益', '乾兑 泽天夬', '巽乾 天风姤',
    '坤兑 泽地萃', '巽坤 地风升', '坎兑 泽水困', '巽坎 水风井',
    '离兑 泽火革', '巽离 火风鼎', '震震 震为雷', '艮艮 艮为山',
    '艮巽 风山渐', '兑震 雷泽归妹', '离震 雷火丰', '艮离 火山旅',
    '巽巽 巽为风', '兑兑 兑为泽', '坎巽 风水涣', '兑坎 水泽节',
    '兑巽 风泽中孚', '艮震 雷山小过', '离坎 水火既济', '坎离 火水未济',
];
const oracle = new Map(kingWen.map(row => {
    const [pair, name] = row.split(' ');
    const [xiaGua, shangGua] = pair;
    return [trigram[xiaGua] + trigram[shangGua], { shangGua, xiaGua, name }];
}));
assert.equal(oracle.size, 64);
assert.equal(new Set([...oracle.values()].map(gua => gua.name)).size, 64);

const denominations = ['老阴', '少阳', '少阴', '老阳'];
const yaoNames = ['初爻', '二爻', '三爻', '四爻', '五爻', '上爻'];
const totals = {};
const failedAssertions = {};
const linesByMovingCount = Array(7).fill(0);

function* tuples(values, length) {
    if (length === 0) {
        yield [];
        return;
    }
    for (const first of values) {
        for (const rest of tuples(values, length - 1)) yield [first, ...rest];
    }
}

function suite(name, inputs, check, reportEach = false) {
    const totalsForSuite = { pass: 0, fail: 0, firstFailure: undefined };
    totals[name] = totalsForSuite;
    for (const input of inputs) {
        const differences = [];
        const same = (label, actual, expected) => {
            try {
                assert.deepEqual(actual, expected);
            } catch {
                differences.push({ label, expected, actual });
                if (!failedAssertions[label]) failedAssertions[label] = 0;
                failedAssertions[label]++;
            }
        };
        check(input, same);
        if (differences.length) {
            totalsForSuite.fail++;
            const failure = { input, differences };
            totalsForSuite.firstFailure ??= failure;
            if (reportEach) console.log(JSON.stringify({ suite: name, ...failure }));
        } else {
            totalsForSuite.pass++;
        }
    }
}

function bitsFor(values) {
    return values.map(value => value % 2).join('');
}

function checkLines(values, same, app) {
    const bits = bitsFor(values);
    const changed = values.slice();
    const positions = [];
    for (const [i, value] of values.entries()) {
        // 铜钱总数 6、9 为动爻。变后用相反奇偶的静爻总数表示。
        if (value === 6 || value === 9) {
            changed[i] = value === 6 ? 7 : 8;
            positions.push(i + 1);
        }
    }
    const types = values.map(value => denominations[value - 6]);
    const ben = app.getBenGua(types);
    const bian = app.getBianGua(types);
    const moving = app.getDongYao(types);
    const summary = app.generateResultText('R1', ben, bian, moving, types).split('\n');
    const expectBen = oracle.get(bits);
    const expectBian = oracle.get(bitsFor(changed));
    const format = gua => `${gua.name}（${gua.shangGua}上${gua.xiaGua}下）`;
    same('本卦', ben, expectBen);
    same('变卦', bian, expectBian);
    same('动爻位置', moving, positions);
    same('动爻数量', moving.length, positions.length);
    same('缺失起卦时间提示', summary[3], '原始起卦时间未记录');
    same('导出本卦', summary[5], '本卦：' + format(expectBen));
    same('导出变卦', summary[6], '变卦：' + (positions.length ? format(expectBian) : '无（静卦）'));
    same('导出动爻', summary[7], '动爻：' + (positions.map(i => `第${i}爻`).join('、') || '无'));
    const expectedRows = values.map((value, i) => {
        const line = value % 2 ? '━━━━━' : '━ ━';
        return `${yaoNames[i]}：${line}${positions.includes(i + 1) ? '  ✦ 动爻' : ''}`;
    }).reverse();
    same('导出爻位顺序、阴阳、动静', summary.slice(10, 16), expectedRows);
}

const appFile = path.resolve(__dirname, '../app.js');
const inertElement = {};
let fixedWords = [];
let rngCalls = 0;
const nativeWebCrypto = globalThis.crypto;
const app = vm.createContext({
    document: {
        getElementById: () => inertElement,
        querySelector: () => inertElement,
        addEventListener() {},
    },
    localStorage: { getItem: () => null },
    crypto: {
        getRandomValues(buffer) {
            rngCalls++;
            if (fixedWords.length) {
                buffer[0] = fixedWords.shift();
                return buffer;
            }
            return nativeWebCrypto.getRandomValues(buffer);
        },
    },
});
vm.runInContext(fs.readFileSync(appFile, 'utf8'), app, { filename: appFile });
const registry = vm.runInContext('SIXTY_FOUR_GUA', app);
const appCalls = {};
for (const name of ['getBenGua', 'getBianGua', 'getDongYao', 'generateResultText', 'getRandomCoins', 'getYaoType']) {
    appCalls[name] = (...args) => JSON.parse(JSON.stringify(app[name](...args)));
}

suite('名称表（64项）', oracle.values(), (expected, same) => {
    same('表内卦名', registry[expected.shangGua]?.[expected.xiaGua], expected.name);
});
suite('名称表结构', [null], (_, same) => {
    same('上卦键', Object.keys(registry).sort(), Object.keys(trigram).sort());
    same('八组下卦键', Object.values(registry).map(group => Object.keys(group).sort()),
        Array.from({ length: 8 }, () => Object.keys(trigram).sort()));
});
suite('静卦穷举', tuples([7, 8], 6), (values, same) => checkLines(values, same, appCalls));
suite('全量穷举', tuples([6, 7, 8, 9], 6), (values, same) => {
    linesByMovingCount[values.filter(value => value === 6 || value === 9).length]++;
    checkLines(values, same, appCalls);
});

const samples = [
    ['011100', [], '雷风恒', '静卦'], ['000101', [6], '火地晋', '雷地豫'],
    ['010100', [], '雷水解', '静卦'], ['110110', [], '兑为泽', '静卦'],
    ['111111', [], '乾为天', '静卦'], ['000000', [], '坤为地', '静卦'],
    ['111111', [1, 2, 3, 4, 5, 6], '乾为天', '坤为地'],
    ['000000', [1, 2, 3, 4, 5, 6], '坤为地', '乾为天'],
];
suite('指定回归', samples, ([bits, moving, ben, bian], same) => {
    const types = [...bits].map((bit, i) => {
        if (moving.includes(i + 1)) return bit === '1' ? '老阳' : '老阴';
        return bit === '1' ? '少阳' : '少阴';
    });
    const actualMoving = appCalls.getDongYao(types);
    same('样例动爻', actualMoving, moving);
    same('样例本卦', appCalls.getBenGua(types).name, ben);
    same('样例变卦', actualMoving.length ? appCalls.getBianGua(types).name : '静卦', bian);
}, true);

suite('三枚铜钱（8种有序结果）', tuples([false, true], 3), (sides, same) => {
    // 同时覆盖阈值两侧相邻值和 Uint32 端点。
    const words = sides.map((side, i) => side ? [2147483648, 4294967295, 2147483648][i]
        : [2147483647, 0, 2147483647][i]);
    fixedWords = words;
    const callsBefore = rngCalls;
    const actual = appCalls.getRandomCoins();
    same('固定随机输入到三枚正反面', actual, sides);
    same('每次投掷随机调用数', rngCalls - callsBefore, 3);
    const sum = sides.reduce((total, side) => total + (side ? 3 : 2), 0);
    same('币值转爻', appCalls.getYaoType(...actual), denominations[sum - 6]);
    fixedWords = [];
});
suite('Web Crypto 抽样（80,000次投掷）', [80000], (count, same) => {
    const faces = Array(8).fill(0);
    const types = Array(4).fill(0);
    for (let i = 0; i < count; i++) {
        const results = appCalls.getRandomCoins();
        faces[parseInt(results.map(Number).join(''), 2)]++;
        types[denominations.indexOf(appCalls.getYaoType(...results))]++;
    }
    console.log(JSON.stringify({ faceOrder: '000…111', faces, denominations, types }));
    const tolerance = 0.006;
    same('有序组合与 1/8 的偏差 ≤ 0.6 个百分点', faces.every(n => Math.abs(n / count - 1 / 8) <= tolerance), true);
    same('爻型与 1/8、3/8、3/8、1/8 的偏差 ≤ 0.6 个百分点',
        types.every((n, i) => Math.abs(n / count - [1, 3, 3, 1][i] / 8) <= tolerance), true);
});

const summary = Object.values(totals).reduce((sum, group) => ({
    pass: sum.pass + group.pass,
    fail: sum.fail + group.fail,
}), { pass: 0, fail: 0 });
console.log(JSON.stringify({ totals, summary, failedAssertions, linesByMovingCount }, null, 2));
process.exitCode = Number(summary.fail > 0);
