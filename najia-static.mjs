// Jingfang static profile. Rule tables and palace stages are documented in
// docs/audits/R4-A-najia-research.md §3 and frozen in R4-B1-static-contract.md.
export const STATIC_NAJIA_PROFILE_ID = 'jingfang-najia-static-v1';

// Codes run from the bottom line to the top. Each half lists its stem and
// three branches in that same order.
const trigrams = {
    乾: { code: '111', element: '金', inner: '甲子寅辰', outer: '壬午申戌' },
    兑: { code: '110', element: '金', inner: '丁巳卯丑', outer: '丁亥酉未' },
    离: { code: '101', element: '火', inner: '己卯丑亥', outer: '己酉未巳' },
    震: { code: '100', element: '木', inner: '庚子寅辰', outer: '庚午申戌' },
    巽: { code: '011', element: '木', inner: '辛丑亥酉', outer: '辛未巳卯' },
    坎: { code: '010', element: '水', inner: '戊寅辰午', outer: '戊申戌子' },
    艮: { code: '001', element: '土', inner: '丙辰午申', outer: '丙戌子寅' },
    坤: { code: '000', element: '土', inner: '乙未巳卯', outer: '癸丑亥酉' },
};
const branchElements = {
    子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火',
    午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水',
};
const stemOrder = '甲乙丙丁戊己庚辛壬癸';
const branchOrder = '子丑寅卯辰巳午未申酉戌亥';
const generationCycle = [...'木火土金水'];
const relationByOffset = ['兄弟', '子孙', '妻财', '官鬼', '父母'];
const relationOrder = ['兄弟', '父母', '官鬼', '妻财', '子孙'];
const yaoBits = new Map([
    ['老阴', '0'], ['少阴', '0'], ['少阳', '1'], ['老阳', '1'],
]);

// The bottom line is bit 0 of each mask. 游魂 restores line 4
// from 五世; 归魂 then restores the entire lower trigram.
const palaceStages = [
    { mask: 0b000000, category: '本宫', shi: 6 },
    { mask: 0b000001, category: '一世', shi: 1 },
    { mask: 0b000011, category: '二世', shi: 2 },
    { mask: 0b000111, category: '三世', shi: 3 },
    { mask: 0b001111, category: '四世', shi: 4 },
    { mask: 0b011111, category: '五世', shi: 5 },
    { mask: 0b010111, category: '游魂', shi: 4 },
    { mask: 0b010000, category: '归魂', shi: 3 },
];

function makePalaceIndex() {
    const index = Object.create(null);
    for (const [palace, { code, element }] of Object.entries(trigrams)) {
        const sourceCode = code + code;
        for (const { mask, category, shi } of palaceStages) {
            const member = [...sourceCode].map((bit, position) => Number(bit) ^ ((mask >> position) & 1)).join('');
            if (Object.hasOwn(index, member)) return null;
            index[member] = Object.freeze({
                palace, palaceElement: element, category, shi, ying: shi <= 3 ? shi + 3 : shi - 3, sourceCode,
            });
        }
    }
    return Object.keys(index).length === 64 ? Object.freeze(index) : null;
}

function validHalf(half) {
    const [stem, ...branches] = half;
    const stemIndex = stemOrder.indexOf(stem);
    return stemIndex >= 0 && branches.length === 3 && new Set(branches).size === 3 &&
        branches.every(branch => Object.hasOwn(branchElements, branch) && branchOrder.indexOf(branch) % 2 === stemIndex % 2);
}

const palaceIndex = makePalaceIndex();
const validNajia = Object.values(trigrams).every(({ inner, outer }) => validHalf(inner) && validHalf(outer));

// In the generation cycle, my child is one step ahead and what I control
// is two steps ahead. The inverse offsets give parents and officers.
function getRelation(basisElement, lineElement) {
    const basis = generationCycle.indexOf(basisElement);
    const line = generationCycle.indexOf(lineElement);
    return relationByOffset[(line - basis + 5) % 5];
}

function checkedHexagram(value, expectedCode) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const { name, upper, lower } = value;
    if (typeof name !== 'string' || name.trim() !== name || !name || name === '未知卦' ||
        typeof upper !== 'string' || typeof lower !== 'string' ||
        !Object.hasOwn(trigrams, upper) || !Object.hasOwn(trigrams, lower)) return null;
    const code = trigrams[lower].code + trigrams[upper].code;
    return code === expectedCode ? { code, name, upper, lower } : null;
}

function validateDerivation(types, deriveBase) {
    if (typeof deriveBase !== 'function') return null;
    const bits = types.map(type => yaoBits.get(type));
    const movingPositions = [];
    const changedCode = types.map((type, i) => {
        if (type !== '老阴' && type !== '老阳') return bits[i];
        movingPositions.push(i + 1);
        return bits[i] === '1' ? '0' : '1';
    }).join('');

    // Validate the adapter at the boundary, including exceptions from the
    // adapter itself. The application still supplies the canonical names.
    try {
        const result = deriveBase([...types]);
        if (!result || typeof result !== 'object' || Array.isArray(result)) return null;
        const { base, changed, movingPositions: positions } = result;
        if (!Array.isArray(positions) || positions.length !== movingPositions.length ||
            !movingPositions.every((position, i) => Object.hasOwn(positions, i) && positions[i] === position)) return null;

        const main = checkedHexagram(base, bits.join(''));
        if (!main) return null;
        if (!movingPositions.length) return changed === null ? { main, transformed: null, movingPositions } : null;
        const transformed = checkedHexagram(changed, changedCode);
        return transformed ? { main, transformed, movingPositions } : null;
    } catch {
        return null;
    }
}

function assignNajia(inner, outer, basisElement) {
    const pairs = [...inner.slice(1)].map(branch => [inner[0], branch])
        .concat([...outer.slice(1)].map(branch => [outer[0], branch]));
    return pairs.map(([stem, branch], i) => {
        const element = branchElements[branch];
        return {
            position: i + 1, stem, branch, element,
            relation: getRelation(basisElement, element),
        };
    });
}

function buildChart(hexagram, movingPositions, basisPalace) {
    const { palace, palaceElement, category, shi, ying } = palaceIndex[hexagram.code];
    const relationBasisPalace = basisPalace ?? palace;
    const relationBasisElement = trigrams[relationBasisPalace].element;
    const { code, upper, lower } = hexagram;
    const lines = assignNajia(trigrams[lower].inner, trigrams[upper].outer, relationBasisElement)
        .map(line => ({
            ...line,
            yinYang: code[line.position - 1] === '1' ? '阳' : '阴',
            marker: line.position === shi ? '世' : line.position === ying ? '应' : null,
            moving: movingPositions.includes(line.position),
        }));
    return {
        ...hexagram, palace, palaceElement, category, shi, ying,
        relationBasisPalace, relationBasisElement, lines,
    };
}

function addHiddenSpirits(base) {
    const visible = new Set(base.lines.map(line => line.relation));
    const visibleRelations = relationOrder.filter(relation => visible.has(relation));
    const missingRelations = relationOrder.filter(relation => !visible.has(relation));
    const sourceCode = palaceIndex[base.code].sourceCode;
    const { inner, outer } = trigrams[base.palace];
    const hidden = missingRelations.length
        ? assignNajia(inner, outer, base.palaceElement)
            .filter(line => missingRelations.includes(line.relation))
            .map(({ position, stem, branch, element, relation }) => ({
                position, flyPosition: position, sourceCode, stem, branch, element, relation,
            }))
        : [];
    return { ...base, visibleRelations, missingRelations, hidden };
}

const failure = (code, position = null) => ({ ok: false, error: { code, position } });

/**
 * @param {readonly string[]} types Six existing app line types, bottom first.
 * @param {Function} deriveBase Pure synchronous adapter for the app's base, changed and moving lines.
 * @param {{profileId?: string}} [options] Omit to use the current static profile.
 */
export function computeStaticNajia(types, deriveBase, options) {
    if (!Array.isArray(types) || types.length !== 6) return failure('INVALID_TYPES_LENGTH');
    const input = [];
    for (let i = 0; i < 6; i++) {
        if (!Object.hasOwn(types, i)) return failure('INVALID_YAO_TYPE', i + 1);
        const type = types[i];
        if (!yaoBits.has(type)) return failure('INVALID_YAO_TYPE', i + 1);
        input.push(type);
    }
    const profileId = options?.profileId;
    if (profileId !== undefined && profileId !== STATIC_NAJIA_PROFILE_ID) return failure('UNSUPPORTED_PROFILE');

    const derivation = validateDerivation(input, deriveBase);
    if (!derivation) return failure('INVALID_BASE_DERIVATION');

    const { main, transformed, movingPositions } = derivation;
    if (!validNajia || !palaceIndex?.[main.code] || (transformed && !palaceIndex[transformed.code])) {
        return failure('RULE_DATA_INCONSISTENT');
    }
    const base = addHiddenSpirits(buildChart(main, movingPositions));
    const changed = transformed ? buildChart(transformed, movingPositions, base.palace) : null;
    return { ok: true, profileId: STATIC_NAJIA_PROFILE_ID, base, changed, movingPositions };
}
