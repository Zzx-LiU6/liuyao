'use strict';

const assert = require('node:assert/strict');
const evidence = require('./fixtures/r4-b1/evidence.json');
const staticData = require('./fixtures/r4-b1/static-charts.json');
const changeData = require('./fixtures/r4-b1/change-cases.json');
const cross = require('./fixtures/r4-b1/cross-reference.json');
const inputs = require('./fixtures/r4-b1/case-inputs.json');

const stems = [...'甲乙丙丁戊己庚辛壬癸'];
const branches = [...'子丑寅卯辰巳午未申酉戌亥'];
const elementByBranch = new Map([
    ['木', '寅卯'], ['火', '巳午'], ['土', '辰戌丑未'], ['金', '申酉'], ['水', '亥子'],
].flatMap(([element, chars]) => [...chars].map(branch => [branch, element])));
const relations = ['兄弟', '父母', '官鬼', '妻财', '子孙'];
const permitted = new Set(relations);
const categories = ['本宫', '一世', '二世', '三世', '四世', '五世', '游魂', '归魂'];
const validPositions = [1, 2, 3, 4, 5, 6];
const trigrams = [...'坤震坎兑艮离巽乾'];
const fromBits = bits => trigrams[parseInt([...bits].reverse().join(''), 2)];
const typeMap = {
    少阴: [0, false], 老阴: [0, true], 少阳: [1, false], 老阳: [1, true],
};
const orderedUnique = (values) => [...new Set(values)].sort();
const withoutProperties = (record, omitted) =>
    Object.fromEntries(Object.entries(record).filter(([key]) => !omitted.includes(key)));

function checkEvidence(id) {
    const source = evidence[id];
    assert.ok(source, `Unknown evidence ${id}`);
    for (const field of ['title', 'edition', 'locator', 'url', 'reviewed', 'supports', 'differenceOrLimit']) {
        assert.ok(source[field]?.trim(), `${id} requires ${field}`);
    }
    assert.equal(typeof source.originalChecked, 'boolean');
    if (source.url.startsWith('https://github.com/')) {
        assert.match(source.revision, /^[a-f0-9]{40}$/);
        assert.ok(source.url.includes(source.revision));
    }
}

// C — schema and internal consistency only. This file does not call the expansion script.
assert.equal(staticData.schemaVersion, 1);
assert.equal(changeData.schemaVersion, 1);
assert.equal(staticData.status, 'candidate');
assert.equal(changeData.status, 'candidate');
assert.equal(staticData.profileId, 'jingfang-najia-static-v1');
assert.equal(changeData.profileId, staticData.profileId);
const charts = new Map(staticData.charts.map(chart => [chart.code, chart]));
assert.equal(staticData.charts.length, 64);
assert.equal(charts.size, 64);
assert.equal(new Set(staticData.charts.map(x => x.name)).size, 64);
for (const palace of trigrams) {
    const chartsInPalace = staticData.charts.filter(chart => chart.palace === palace);
    assert.deepEqual(chartsInPalace.map(chart => chart.category).sort(), [...categories].sort());
}
let hiddenCount = 0;
for (const chart of charts.values()) {
    assert.match(chart.code, /^[01]{6}$/);
    assert.equal(chart.lower, fromBits(chart.code.slice(0, 3)));
    assert.equal(chart.upper, fromBits(chart.code.slice(3)));
    assert.ok(trigrams.includes(chart.palace));
    assert.ok(validPositions.includes(chart.shi) && validPositions.includes(chart.ying));
    assert.equal(Math.abs(chart.shi - chart.ying), 3);
    assert.equal(chart.shi, [6, 1, 2, 3, 4, 5, 4, 3][categories.indexOf(chart.category)]);
    assert.deepEqual(chart.lines.map(line => line.position), validPositions);
    for (const line of chart.lines) {
        const s = stems.indexOf(line.stem);
        const b = branches.indexOf(line.branch);
        assert.ok(s >= 0 && b >= 0 && s % 2 === b % 2, `${chart.code} ${line.position}: invalid 干支`);
        assert.equal(line.element, elementByBranch.get(line.branch));
        assert.ok(permitted.has(line.relation));
        assert.equal(line.yinYang, chart.code[line.position - 1] === '1' ? '阳' : '阴');
        assert.equal(line.marker, line.position === chart.shi ? '世' : line.position === chart.ying ? '应' : null);
    }
    const visible = orderedUnique(chart.lines.map(line => line.relation));
    assert.deepEqual(chart.visibleRelations, relations.filter(label => visible.includes(label)));
    assert.deepEqual(chart.missingRelations, relations.filter(label => !visible.includes(label)));
    assert.ok(Array.isArray(chart.hidden), 'Candidate fixtures must distinguish [] from unknown');
    const pure = staticData.charts.find(row => row.palace === chart.palace && row.category === '本宫');
    assert.ok(pure);
    const expectedPositions = pure.lines.filter(line => chart.missingRelations.includes(line.relation)).map(line => line.position);
    assert.deepEqual(chart.hidden.map(hidden => hidden.position), expectedPositions);
    for (const hidden of chart.hidden) {
        assert.ok(validPositions.includes(hidden.position));
        assert.equal(hidden.position, hidden.flyPosition);
        assert.equal(hidden.sourceCode, pure.code);
        assert.ok(chart.missingRelations.includes(hidden.relation));
        for (const key of ['stem', 'branch', 'element', 'relation']) {
            assert.equal(hidden[key], pure.lines[hidden.position - 1][key]);
        }
        hiddenCount++;
    }
}

assert.equal(changeData.cases.length, inputs.length);
assert.equal(new Set(changeData.cases.map(item => item.id)).size, inputs.length);
const covered = new Set();
for (const [index, item] of changeData.cases.entries()) {
    const base = charts.get(item.baseCode);
    assert.ok(base);
    const spec = inputs[index];
    for (const key of ['id', 'baseCode', 'movingPositions', 'tags', 'evidence']) assert.deepEqual(item[key], spec[key]);
    assert.ok(item.evidence.length);
    item.evidence.forEach(checkEvidence);
    assert.equal(item.types.length, 6);
    item.types.forEach(type => assert.ok(Object.hasOwn(typeMap, type)));
    const derivedBits = item.types.map(type => typeMap[type][0]);
    assert.equal(derivedBits.join(''), item.baseCode);
    const moving = item.types.flatMap((type, i) => typeMap[type][1] ? [i + 1] : []);
    assert.deepEqual(moving, item.movingPositions);
    const changedCode = derivedBits.map((bit, i) => moving.includes(i + 1) ? 1 - bit : bit).join('');
    if (moving.length === 0) {
        assert.equal(item.changed, null);
        covered.add('静卦');
        continue;
    }
    const changed = item.changed;
    assert.equal(changed.code, changedCode);
    const target = charts.get(changed.code);
    for (const key of ['name', 'upper', 'lower', 'palace', 'palaceElement', 'category', 'shi', 'ying']) {
        assert.equal(changed[key], target[key]);
    }
    assert.equal(changed.relationBasisPalace, base.palace);
    assert.equal(changed.relationBasisElement, base.palaceElement);
    assert.equal(Object.hasOwn(changed, 'hidden'), false);
    assert.deepEqual(changed.lines.map(line => line.position), validPositions);
    for (const [i, line] of changed.lines.entries()) {
        const { relation, independentRelation, moving: isMoving, ...staticFields } = line;
        assert.deepEqual(staticFields, withoutProperties(target.lines[i], ['relation']));
        assert.equal(independentRelation, target.lines[i].relation);
        assert.ok(permitted.has(relation));
        assert.equal(isMoving, moving.includes(i + 1));
        if (changed.palaceElement === base.palaceElement) assert.equal(relation, independentRelation);
        if (!isMoving && (line.stem !== base.lines[i].stem || line.branch !== base.lines[i].branch)) {
            covered.add('静位纳甲变化');
        }
    }
    covered.add(moving.length === 1 ? '单动' : moving.length === 6 ? '全动' : '多动');
    covered.add(changed.palace === base.palace ? '同宫' : '异宫');
    if (changed.palaceElement !== base.palaceElement) covered.add('异五行');
    if (changed.shi !== base.shi) covered.add('独立世应不同');
    if (base.hidden.some(h => changed.lines.some(line => line.relation === h.relation))) {
        covered.add('变盘补足本卦伏亲');
    }
}
for (const tag of ['静卦', '单动', '多动', '全动', '同宫', '异宫', '异五行', '静位纳甲变化', '独立世应不同', '变盘补足本卦伏亲']) {
    assert.ok(covered.has(tag), tag);
}
for (const category of ['游魂', '归魂']) {
    assert.equal(inputs.filter(spec => spec.tags.includes(category) && charts.get(spec.baseCode).category === category).length, 8);
}
console.log(`C PASS: 64 卦、384 爻位、${hiddenCount} 条伏神、${changeData.cases.length} 组样例，覆盖 10 类语义场景及全部游魂归魂。`);

// B — reference implementations agree on these compared fields, not independent historical proof.
checkEvidence(cross.source);
const crossByCode = new Map(cross.rows.map(row => [row.code, row]));
assert.equal(cross.rows.length, 64);
assert.equal(crossByCode.size, 64);
for (const chart of charts.values()) {
    const ref = crossByCode.get(chart.code);
    assert.ok(ref);
    for (const key of ['name', 'lower', 'upper', 'palace', 'palaceElement', 'category', 'shi', 'ying']) {
        assert.equal(chart[key], ref[key], `${chart.name} ${key}`);
    }
    assert.deepEqual(chart.lines.map(line => [line.stem + line.branch, line.element, line.relation]), ref.lines);
}
const comparisonCount = changeData.cases.filter(item => item.changed).length;
for (const item of changeData.cases) {
    if (!item.changed) continue;
    const base = charts.get(item.baseCode);
    // Compare the same-chart relation against a different reference's own palace
    // of the same element. Reference samples need not share the changed line's stem.
    for (const line of item.changed.lines) {
        const refs = cross.rows.filter(row => row.palaceElement === base.palaceElement)
            .flatMap(row => row.lines).filter(([, element]) => element === line.element)
            .map(([, , relation]) => relation);
        assert.deepEqual(orderedUnique(refs), [line.relation]);
    }
}
console.log(`B PASS: 宫、类别、世应及 384 位干支五行六亲与固定 Taoracle 结果一致；${comparisonCount} 个变盘的 ${comparisonCount * 6} 位同盘六亲亦核对。`);

// A — independently documented named chart passages, limited to recorded fields.
const qian = changeData.cases.find(item => item.id === 'qian-xiaochu');
assert.deepEqual(qian.movingPositions, [4]);
assert.equal(qian.changed.name, '风天小畜');
assert.deepEqual([qian.changed.lines[3].branch, qian.changed.lines[3].relation], ['未', '父母']);
assert.equal(charts.get(qian.baseCode).lines[3].branch, '午');
assert.equal(qian.changed.lines[3].independentRelation, '妻财');
const fu = changeData.cases.find(item => item.id === 'fu-zhen');
assert.deepEqual(fu.movingPositions, [4]);
assert.deepEqual([fu.changed.lines[3].branch, fu.changed.lines[3].relation], ['午', '父母']);
assert.deepEqual([charts.get(fu.baseCode).shi, charts.get(fu.baseCode).ying, fu.changed.shi, fu.changed.ying], [1, 4, 6, 3]);
const gou = charts.get('011111');
assert.ok(gou.hidden.some(h => h.position === 2 && h.flyPosition === 2 && h.stem + h.branch === '甲寅' && h.relation === '妻财'));
assert.deepEqual(['111111', '000000'].map(code => charts.get(code).lines.map(line => line.stem).join('')),
    ['甲甲甲壬壬壬', '乙乙乙癸癸癸']);
console.log('A 限定核对：乾之小畜、复之震的具名转录字段吻合。没有原刊校勘覆盖，不能据此认定 64 卦发布级正确。');
