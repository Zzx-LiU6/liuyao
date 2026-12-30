import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeStaticNajia } from '../najia-static.mjs';
import { computeNajiaTime } from '../najia-time.mjs';
import { jieInYear } from '../najia-time-terms.mjs';

const read = file => readFileSync(new URL('./fixtures/' + file, import.meta.url), 'utf8');
const charts = JSON.parse(read('r4-b1/static-charts.json')).charts;
const byName = new Map(charts.map(chart => [chart.name, chart]));
const byCode = new Map(charts.map(chart => [chart.code, chart]));
const termJie = '小寒 立春 惊蛰 清明 立夏 芒种 小暑 立秋 白露 寒露 立冬 大雪'.split(' ');

// Independent transcription from the page-labelled 古吴版 text, scan
// transcription p.12, printed p.2. The OCR placeholder glyphs are discarded.
const palaces = [
    '乾金 乾为天 天风姤 天山遁 天地否 风地观 山地剥 火地晋 火天大有',
    '坎水 坎为水 水泽节 水雷屯 水火既济 泽火革 雷火丰 地火明夷 地水师',
    '艮土 艮为山 山火贲 山天大畜 山泽损 火泽睽 天泽履 风泽中孚 风山渐',
    '震木 震为雷 雷地豫 雷水解 雷风恒 地风升 水风井 泽风大过 泽雷随',
    '巽木 巽为风 风天小畜 风火家人 风雷益 天雷无妄 火雷噬嗑 山雷颐 山风蛊',
    '离火 离为火 火山旅 火风鼎 火水未济 山水蒙 风水涣 天水讼 天火同人',
    '坤土 坤为地 地雷复 地泽临 地天泰 雷天大壮 泽天夬 水天需 水地比',
    '兑金 兑为泽 泽水困 泽地萃 泽山咸 水山蹇 地山谦 雷山小过 雷泽归妹',
];
// 古吴版 pp.13–14, 六亲歌 and 世应章. The grade sequence is checked with
// 安世应诀 in the other available transcription, with its provenance caveat.
const ranks = '本宫 一世 二世 三世 四世 五世 游魂 归魂'.split(' ');
const seats = [6, 1, 2, 3, 4, 5, 4, 3];
const elements = '金土木火水';
const kin = {
    金: '兄弟 父母 妻财 官鬼 子孙',
    水: '父母 官鬼 子孙 妻财 兄弟',
    土: '子孙 兄弟 官鬼 父母 妻财',
    火: '妻财 子孙 父母 兄弟 官鬼',
    木: '官鬼 妻财 兄弟 子孙 父母',
};
// 支五行 transcribed from pp.12–13. 艮 is OCR'ed 辰, confirmed by 八卦
// context and the other transcription's 艮 entry. Stems come from 安装纳甲表
// in the uncollated 卜筮正宗 compilation, corroboration only.
const assignments = {
    乾: ['甲', '子水寅木辰土', '壬', '午火申金戌土'],
    坎: ['戊', '寅木辰土午火', '戊', '申金戌土子水'],
    艮: ['丙', '辰土午火申金', '丙', '戌土子水寅木'],
    震: ['庚', '子水寅木辰土', '庚', '午火申金戌土'],
    巽: ['辛', '丑土亥水酉金', '辛', '未土巳火卯木'],
    离: ['己', '卯木丑土亥水', '己', '酉金未土巳火'],
    坤: ['乙', '未土巳火卯木', '癸', '丑土亥水酉金'],
    兑: ['丁', '巳火卯木丑土', '丁', '亥水酉金未土'],
};

function calculate(types) {
    const code = (values, transformed) => values.map(type => {
        if (type === '老阳') return transformed ? '0' : '1';
        if (type === '老阴') return transformed ? '1' : '0';
        return type === '少阳' ? '1' : '0';
    }).join('');
    const output = computeStaticNajia(types, values => {
        const movingPositions = values.flatMap((type, index) => type.startsWith('老') ? [index + 1] : []);
        return {
            base: byCode.get(code(values, false)),
            changed: movingPositions.length ? byCode.get(code(values, true)) : null,
            movingPositions,
        };
    });
    assert.equal(output.ok, true);
    return output;
}
const staticCast = name => calculate([...byName.get(name).code].map(bit => bit === '1' ? '少阳' : '少阴')).base;

for (const row of palaces) {
    const [key, ...names] = row.split(' ');
    assert.equal(names.length, 8);
    const [palace, element] = key;
    for (const [index, name] of names.entries()) {
        const fixture = byName.get(name);
        const result = staticCast(name);
        for (const chart of [fixture, result]) {
            assert.deepEqual([chart.palace, chart.palaceElement, chart.category, chart.shi, chart.ying],
                [palace, element, ranks[index], seats[index], (seats[index] + 2) % 6 + 1], name);
            const [innerStem, inside] = assignments[chart.lower];
            const [, , outerStem, outside] = assignments[chart.upper];
            const branchElements = (inside + outside).match(/../gu);
            assert.deepEqual(chart.lines.map(line => [line.stem, line.branch + line.element, line.relation]),
                branchElements.map((pair, i) => [
                    i < 3 ? innerStem : outerStem,
                    pair,
                    kin[element].split(' ')[elements.indexOf(pair[1])],
                ]), name);
        }
    }
}

// The text explicitly places these four hidden lines on their corresponding flies.
// It uses them in an interpretive context; listing all missing categories is product policy.
for (const [name, position, branch, fly, relation] of [
    ['天风姤', 2, '寅', '亥', '妻财'],
    ['天山遁', 1, '子', '辰', '子孙'],
    ['山火贲', 2, '午', '丑', '父母'],
    ['山火贲', 3, '申', '亥', '子孙'],
]) {
    const chart = staticCast(name);
    const hidden = chart.hidden.find(entry => entry.position === position);
    assert.deepEqual([hidden.flyPosition, hidden.branch, chart.lines[position - 1].branch, hidden.relation],
        [position, branch, fly, relation], name);
}
for (const { types, base, changed, moving, lines } of [
    { types: ['老阳','少阳','少阳','少阳','少阳','老阴'], base: '泽天夬', changed: '天风姤', moving: [1,6],
        lines: [[1,'丑','兄弟'], [6,'戌','兄弟']] },
    { types: ['老阳','少阳','老阳','老阴','少阳','老阴'], base: '水天需', changed: '天水讼', moving: [1,3,4,6],
        lines: [[1,'寅','官鬼'], [3,'午','父母'], [4,'午','父母'], [6,'戌','兄弟']] },
]) {
    const chart = calculate(types);
    assert.deepEqual([chart.base.name, chart.changed.name, chart.movingPositions], [base, changed, moving]);
    assert.deepEqual(lines.map(([pos]) => {
        const { branch, relation } = chart.changed.lines[pos - 1];
        return [pos, branch, relation];
    }), lines);
}

const days = JSON.parse(read('r4-c/day-reference.json')).cycle;
const starting = [...'甲乙丙丁戊己庚辛壬癸'];
const firstSpirit = '青龙 青龙 朱雀 朱雀 勾陈 腾蛇 白虎 白虎 玄武 玄武'.split(' ');
const voidByXun = { 甲子:'戌亥', 甲戌:'申酉', 甲申:'午未', 甲午:'辰巳', 甲辰:'寅卯', 甲寅:'子丑' };
const seen = { stems: new Set(), xun: new Set() };
for (const [day, stemBranch] of days) {
    const result = await computeNajiaTime({ iso: day + 'T12:00:00Z', utcOffsetMinutes: 0 });
    assert.equal(result.pillars.day.name, stemBranch);
    const stem = stemBranch[0];
    assert.equal(result.sixSpirits.first, firstSpirit[starting.indexOf(stem)]);
    assert.equal(result.xun.voidBranches.join(''), voidByXun[result.xun.start]);
    seen.stems.add(stem);
    seen.xun.add(result.xun.start);
}
assert.deepEqual([seen.stems.size, seen.xun.size], [10, 6]);
console.log('Texts: 64 palace charts, 384 line assignments, 4 named hidden positions, 2 changed charts, 10 spirits starting stems, 6 void groups');

const splitCsv = str => str.trim().split('\n').slice(1).map(line => line.split(','));
const older = new Map(splitCsv(read('r4-c/jie-reference.csv')).map(([year, month, ae, de421, scale]) =>
    [year + '-' + month, { ae, de421, scale }]));
const rows = splitCsv(read('r4-e/de440s-jie-reference.csv')).map(([year, month, iso, scale, modeledUt1]) => {
    const start = older.get(year + '-' + month);
    const actual = jieInYear(Number(year))[Number(month) - 1];
    assert.equal(actual.name, termJie[Number(month) - 1]);
    assert.equal(scale, Number(year) < 1972 ? 'UT1' : 'UTC');
    if (start.de421) assert.equal(scale, start.scale);
    const reference = Date.parse(iso);
    return { year: Number(year), month: Number(month), iso,
        tyme: (actual.timestamp - reference) / 1000,
        tymeVsUt1: (actual.timestamp - Date.parse(modeledUt1)) / 1000,
        ae: (Date.parse(start.ae) - reference) / 1000,
        de421: start.de421 ? (Date.parse(start.de421) - reference) / 1000 : null,
    };
});
assert.equal(new Set(rows.map(row => row.year + '-' + row.month)).size, 2412);
function stats(data, field) {
    const sorted = data.map(row => Math.abs(row[field])).sort((a, b) => a - b);
    const peak = data.reduce((max, row) => Math.abs(row[field]) > Math.abs(max[field]) ? row : max);
    const quantile = fraction => sorted[Math.ceil(sorted.length * fraction) - 1];
    return { size: data.length, medianAbs: quantile(.5), p95Abs: quantile(.95), p99Abs: quantile(.99),
        maxAbs: sorted.at(-1), peak: [peak.year, peak.month, peak.iso, peak[field]] };
}
const all = stats(rows, 'tyme');
const future = stats(rows.filter(row => row.year >= 2053), 'tyme');
assert.equal(future.size, 576);
assert.ok(all.maxAbs <= 120, 'existing boundary prompt must cover observed model difference');
for (const row of rows) {
    const result = await computeNajiaTime({ iso: row.iso, utcOffsetMinutes: 0 });
    assert.equal(result.ok, true, row.iso);
    assert.equal(result.boundary.nearest.name, termJie[row.month - 1], row.iso);
    assert.equal(result.boundary.near, true, row.iso);
}
console.log(JSON.stringify({
    tymeFull: all, tyme2053To2100: future, astronomyEngineFull: stats(rows, 'ae'),
    tymeVsModeledUt12053To2100: stats(rows.filter(row => row.year >= 2053), 'tymeVsUt1'),
    astronomyEngine2053To2100: stats(rows.filter(row => row.year >= 2053), 'ae'),
    de421Overlap: stats(rows.filter(row => row.de421 !== null), 'de421'),
}, null, 2));
