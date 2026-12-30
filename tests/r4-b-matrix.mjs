import { computeStaticNajia, STATIC_NAJIA_PROFILE_ID } from '../najia-static.mjs';

const typesByValue = ['老阴', '少阳', '少阴', '老阳'];

function same(actual, expected, label) {
    if (actual === expected) return;
    if (actual && expected && typeof actual === 'object' && typeof expected === 'object' &&
        Array.isArray(actual) === Array.isArray(expected)) {
        const keys = Object.keys(expected);
        if (keys.length === Object.keys(actual).length &&
            (!Array.isArray(expected) || actual.length === expected.length) &&
            keys.every(key => Object.hasOwn(actual, key))) {
            for (const key of keys) same(actual[key], expected[key], label + '.' + key);
            return;
        }
    }
    throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}

function numericExpectation(values) {
    const baseCode = values.map(value => value % 2).join('');
    const changeCode = values.map(value => Number(value === 6 || value === 7)).join('');
    const movingPositions = values.flatMap((value, i) => value === 6 || value === 9 ? [i + 1] : []);
    return { baseCode, changeCode, movingPositions };
}

function withoutRandom(run) {
    const forbidden = [];
    const originals = [
        [Math, 'random'],
        [globalThis.crypto, 'getRandomValues'],
        [globalThis.crypto, 'randomUUID'],
    ].map(([object, member]) => [object, member, Object.getOwnPropertyDescriptor(object, member)]);
    try {
        for (const [object, member] of originals) {
            Object.defineProperty(object, member, {
                configurable: true,
                value() {
                    forbidden.push(member);
                    throw new Error('Random call: ' + member);
                },
            });
        }
        const result = run();
        same(forbidden, [], 'random calls for the whole suite');
        return result;
    } finally {
        for (const [object, member, descriptor] of originals) {
            if (descriptor) Object.defineProperty(object, member, descriptor);
            else delete object[member];
        }
    }
}

export function checkMatrix({ charts, cases, oracle, reference }, deriveBase) {
    return withoutRandom(() => {
        const chartByCode = new Map(charts.map(row => [row.code, row]));
        const relationPairs = new Set();
        const testCases = new Map(cases.map(item => [item.types.join(','), item]));
        const variations = { static: 0, changed: 0, changedLines: 0, fixed: 0, hidden: 0, staticLines: 0 };
        same(STATIC_NAJIA_PROFILE_ID, 'jingfang-najia-static-v1', 'profile id');
        for (let index = 0; index < 4096; index++) {
            const values = Array.from({ length: 6 }, (_, i) => 6 + ((index >> (2 * i)) & 3));
            const input = values.map(value => typesByValue[value - 6]);
            const types = Object.freeze([...input]);
            const label = values.join('');
            const { baseCode, changeCode, movingPositions } = numericExpectation(values);
            const baseFixture = chartByCode.get(baseCode);
            const base = expectedChart(baseFixture, baseFixture, movingPositions);
            const result = computeStaticNajia(types, deriveBase);
            const hasChange = movingPositions.length > 0;
            const changed = hasChange ? expectedChart(chartByCode.get(changeCode), baseFixture, movingPositions) : null;
            same(result, { ok: true, profileId: STATIC_NAJIA_PROFILE_ID, base, changed, movingPositions }, label);
            same(types, input, label + ' input');
            same(computeStaticNajia(types, deriveBase, { profileId: STATIC_NAJIA_PROFILE_ID }), result, label + ' repeat');

            for (const hidden of result.base.hidden) {
                const fly = result.base.lines[hidden.flyPosition - 1];
                same(fly.position, hidden.position, label + ' hidden/fly slot');
                same(fly, base.lines[hidden.position - 1], label + ' flying line');
            }
            if (hasChange) {
                variations.changed++;
                variations.changedLines += result.changed.lines.length;
                for (const line of result.changed.lines) relationPairs.add(base.palaceElement + line.element);
            } else {
                variations.static++;
                variations.staticLines += result.base.lines.length;
                variations.hidden += result.base.hidden.length;
            }
            const fixed = testCases.get(types.join(','));
            if (fixed) {
                same(result.base.code, fixed.baseCode, fixed.id + ' fixed base');
                same(result.movingPositions, fixed.movingPositions, fixed.id + ' fixed moving');
                const fixedChange = fixed.changed && {
                    ...fixed.changed,
                    lines: fixed.changed.lines.map(({ independentRelation, ...line }) => {
                        same(chartByCode.get(fixed.changed.code).lines[line.position - 1].relation,
                            independentRelation, fixed.id + ' independent changed relation');
                        return line;
                    }),
                };
                same(result.changed, fixedChange, fixed.id + ' fixed changed');
                variations.fixed++;
            }
        }
        same(variations, { static: 64, changed: 4032, changedLines: 24192, fixed: 25, hidden: 56, staticLines: 384 }, 'coverage');
        same(relationPairs.size, 25, 'five-element pair coverage');
        checkRuleExamples(deriveBase);
        return { combinations: 4096, ...variations, relationPairs: relationPairs.size, ruleExamples: 6, errors: checkErrors(deriveBase) };

        function expectedChart(fixture, basis, moving) {
            const { shangGua, xiaGua, name } = oracle[fixture.code];
            const relationRow = reference.relationMatrix[basis.palaceElement];
            const { hidden, visibleRelations, missingRelations, ...common } = fixture;
            return {
                ...common, name, upper: shangGua, lower: xiaGua,
                relationBasisPalace: basis.palace, relationBasisElement: basis.palaceElement,
                lines: fixture.lines.map(line => ({
                    ...line,
                    relation: relationRow[reference.elementOrder.indexOf(line.element)],
                    moving: moving.includes(line.position),
                })),
                ...(fixture === basis && { hidden, visibleRelations, missingRelations }),
            };
        }
    });
}

function checkRuleExamples(deriveBase) {
    const cast = (...values) => computeStaticNajia(values.map(value => typesByValue[value - 6]), deriveBase);
    const qian = cast(7, 7, 7, 9, 7, 7);
    same(qian.base.lines.map(line => line.stem).join(''), '甲甲甲壬壬壬', 'Qian stems');
    same(qian.base.hidden, [], 'Qian has no hidden spirits');
    same([qian.base.lines[3].branch, qian.changed.lines[3].branch, qian.changed.lines[3].relation],
        ['午', '未', '父母'], 'Qian to Xiaochu named case');
    same([qian.changed.palaceElement, qian.changed.relationBasisElement], ['木', '金'], 'distinct palace basis');
    same([qian.changed.lines[4].moving, qian.changed.lines[4].yinYang, qian.changed.lines[4].branch],
        [false, '阳', '巳'], 'the changed trigram also changes a still line');

    const kun = cast(8, 8, 8, 8, 8, 8);
    same(kun.base.lines.map(line => line.stem).join(''), '乙乙乙癸癸癸', 'Kun stems');

    const gou = cast(8, 7, 7, 7, 7, 7);
    same([gou.base.lower, gou.base.palace, gou.base.palaceElement], ['巽', '乾', '金'], 'palace is not the lower trigram');
    same(gou.base.hidden, [{
        position: 2, flyPosition: 2, sourceCode: '111111', stem: '甲', branch: '寅', element: '木', relation: '妻财',
    }], 'Gou hidden spirit');
    const flyingLine = gou.base.lines[gou.base.hidden[0].flyPosition - 1];
    same([flyingLine.stem, flyingLine.branch, flyingLine.element], ['辛', '亥', '水'], 'Gou flying line');

    const dun = cast(8, 8, 7, 7, 7, 7);
    same(dun.base.missingRelations, ['妻财', '子孙'], 'Dun has two missing relations');
    same(dun.base.hidden.map(line => line.position), [1, 2], 'Dun has two hidden slots in order');

    const gouToQian = cast(6, 7, 7, 7, 7, 7);
    same(gouToQian.base.hidden, gou.base.hidden, 'changed lines do not count as visible in the base');
    same(gouToQian.changed.lines[1].relation, '妻财', 'transformed chart shows the missing relation');

    const fu = cast(7, 8, 8, 6, 8, 8);
    same([fu.base.name, fu.changed.name, fu.base.lines[3].branch, fu.base.lines[3].relation,
        fu.changed.lines[3].branch, fu.changed.lines[3].relation],
        ['地雷复', '震为雷', '丑', '兄弟', '午', '父母'], 'Fu to Zhen named case');
    same([fu.base.shi, fu.base.ying, fu.changed.shi, fu.changed.ying], [1, 4, 6, 3], 'Fu and Zhen theoretical markers');
}

function checkErrors(deriveBase) {
    const valid = Object.freeze(Array(6).fill('少阳'));
    const moving = Object.freeze(['少阳', '少阳', '少阳', '老阳', '少阳', '少阳']);
    const replaceLine = value => valid.map((line, i) => i === 3 ? value : line);
    let errors = 0;
    const expect = (answer, code, position = null) => {
        same(answer, { ok: false, error: { code, position } }, code + ' #' + (errors + 1));
        errors++;
    };
    const forbiddenAdapter = () => { throw new Error('Validation should reject before adapter'); };
    for (const input of [undefined, null, '少阳', {}, new Uint8Array(6), [], valid.slice(1), [...valid, '少阳']]) {
        expect(computeStaticNajia(input, forbiddenAdapter, { profileId: 'future' }), 'INVALID_TYPES_LENGTH');
    }
    const sparse = [...valid];
    delete sparse[3];
    for (const input of [sparse, ...[undefined, null, 7, 'yang', ' 少阳', '', {}, true, 'toString'].map(replaceLine)]) {
        expect(computeStaticNajia(input, forbiddenAdapter, { profileId: 'future' }), 'INVALID_YAO_TYPE', 4);
    }
    for (const profileId of ['future', '', null, 1]) {
        expect(computeStaticNajia(valid, forbiddenAdapter, { profileId }), 'UNSUPPORTED_PROFILE');
    }
    const staticData = deriveBase(valid);
    const movingData = deriveBase(moving);
    for (const adapter of [
        undefined, null, {}, forbiddenAdapter, () => undefined, () => [], () => Promise.resolve(staticData),
        () => ({ ...staticData, base: { ...staticData.base, name: '未知卦' } }),
        () => ({ ...staticData, base: { ...staticData.base, name: ' ' } }),
        () => ({ ...staticData, base: { ...staticData.base, code: 'not-a-code', upper: 'unknown' } }),
        () => ({ ...staticData, base: { ...staticData.base, lower: '坤' } }),
        () => ({ ...staticData, changed: staticData.base }),
        () => ({ ...staticData, changed: undefined }),
        () => ({ ...staticData, movingPositions: [1] }),
        () => ({ ...staticData, movingPositions: null }),
        () => ({ ...staticData, get base() { throw new Error('invalid property'); } }),
    ]) expect(computeStaticNajia(valid, adapter), 'INVALID_BASE_DERIVATION');

    for (const invalid of [
        { ...movingData, movingPositions: Array(1) },
        { ...movingData, movingPositions: ['4'] },
        { ...movingData, movingPositions: [2] },
        { ...movingData, movingPositions: [4, 4] },
        { ...movingData, changed: null },
        { ...movingData, changed: movingData.base },
    ]) expect(computeStaticNajia(moving, () => invalid), 'INVALID_BASE_DERIVATION');

    const expected = computeStaticNajia(valid, deriveBase);
    const reuse = computeStaticNajia(valid, copy => {
        const result = deriveBase(copy);
        copy[0] = '老阴';
        return result;
    });
    same(reuse, expected, 'adapter gets a copy');
    same(valid, Array(6).fill('少阳'), 'adapter cannot mutate input');
    reuse.base.lines[0].branch = '丑';
    same(computeStaticNajia(valid, deriveBase), expected, 'caller cannot mutate shared rules or later outputs');
    same(JSON.parse(JSON.stringify(expected)), expected, 'JSON-safe result');
    return errors;
}
