import { auditNajiaTimeZone, computeNajiaTime, NAJIA_TIME_PROFILE_ID } from '../najia-time.mjs';
import { jieInYear } from '../najia-time-terms.mjs';

const dayMs = 86_400_000;
const termNames = '小寒 立春 惊蛰 清明 立夏 芒种 小暑 立秋 白露 寒露 立冬 大雪'.split(' ');
const expectedMonthBranches = [...'丑寅卯辰巳午未申酉戌亥子'];
const godSequence = ['青龙', '朱雀', '勾陈', '腾蛇', '白虎', '玄武'];
const starts = { 甲: '青龙', 乙: '青龙', 丙: '朱雀', 丁: '朱雀', 戊: '勾陈', 己: '腾蛇',
    庚: '白虎', 辛: '白虎', 壬: '玄武', 癸: '玄武' };
const voids = { 子: '戌亥', 戌: '申酉', 申: '午未', 午: '辰巳', 辰: '寅卯', 寅: '子丑' };
const hours = '子丑寅卯辰巳午未申酉戌亥';
const hourStems = ['甲乙丙丁戊己庚辛壬癸甲乙', '丙丁戊己庚辛壬癸甲乙丙丁', '戊己庚辛壬癸甲乙丙丁戊己',
    '庚辛壬癸甲乙丙丁戊己庚辛', '壬癸甲乙丙丁戊己庚辛壬癸'];
const monthStems = { 甲己: '丙丁戊己庚辛壬癸甲乙丙丁', 乙庚: '戊己庚辛壬癸甲乙丙丁戊己',
    丙辛: '庚辛壬癸甲乙丙丁戊己庚辛', 丁壬: '壬癸甲乙丙丁戊己庚辛壬癸', 戊癸: '甲乙丙丁戊己庚辛壬癸甲乙' };
const sexagenaryYears = ('甲子 乙丑 丙寅 丁卯 戊辰 己巳 庚午 辛未 壬申 癸酉 ' +
    '甲戌 乙亥 丙子 丁丑 戊寅 己卯 庚辰 辛巳 壬午 癸未 甲申 乙酉 丙戌 丁亥 戊子 己丑 庚寅 辛卯 壬辰 癸巳 ' +
    '甲午 乙未 丙申 丁酉 戊戌 己亥 庚子 辛丑 壬寅 癸卯 甲辰 乙巳 丙午 丁未 戊申 己酉 庚戌 辛亥 壬子 癸丑 ' +
    '甲寅 乙卯 丙辰 丁巳 戊午 己未 庚申 辛酉 壬戌 癸亥').split(' ');
const utc = timestamp => new Date(timestamp).toISOString();
const values = result => Object.values(result.pillars).map(pillar => pillar.name);

function same(actual, expected, label) {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw new Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
    }
}

async function fromTime(iso, utcOffsetMinutes = 0, timeZone) {
    const startedAt = Object.freeze({ iso, utcOffsetMinutes, timeZone });
    const answer = await computeNajiaTime(startedAt);
    same(answer.ok, true, 'time ' + iso + ' offset ' + utcOffsetMinutes);
    same(answer.source, { iso, utcOffsetMinutes, timeZone: timeZone ?? null }, 'input preservation');
    return answer;
}

function solarNames(chart, year, month) {
    const solarYear = month === 1 ? year - 1 : year;
    const stemBranch = sexagenaryYears[((solarYear - 1984) % 60 + 60) % 60];
    const group = Object.keys(monthStems).find(key => key.includes(stemBranch[0]));
    same(chart.pillars.year.name, stemBranch, 'year at ' + chart.source.iso);
    same(chart.pillars.month.name, monthStems[group][month === 1 ? 11 : month - 2] + expectedMonthBranches[month - 1],
        'month at ' + chart.source.iso);
    same(chart.monthBranch, expectedMonthBranches[month - 1], 'month branch');
}

async function checkTerms(csv) {
    const rows = csv.trim().split('\n').slice(1).map(row => row.split(','));
    let jplCount = 0;
    let boundaryChecks = 0;
    let maxAe = 0;
    let maxJpl = 0;
    for (const [yearText, monthText, ae, jpl, scale] of rows) {
        const year = Number(yearText);
        const month = Number(monthText);
        const term = jieInYear(year)[month - 1];
        const stamp = term.timestamp;
        const aeError = Math.abs(stamp - Date.parse(ae));
        if (aeError > 90_000) throw new Error('Astronomy Engine tolerance: ' + ae);
        maxAe = Math.max(aeError, maxAe);
        if (jpl) {
            same(scale, year < 1972 ? 'UT1' : 'UTC', 'ephemeris scale');
            const jplError = Math.abs(stamp - Date.parse(jpl));
            if (jplError > 15_000) throw new Error('DE421 tolerance: ' + jpl);
            maxJpl = Math.max(jplError, maxJpl);
            jplCount++;
        }
        same(term.name, termNames[month - 1], 'Jie name');
        if (year < 1900 || year > 2100) continue;
        const offset = (month % 2 ? -300 : 480);
        const modelBoundary = { name: term.name, utcIso: utc(stamp) };
        const beforeMonth = month === 1 ? 12 : month - 1;
        const beforeYear = month === 1 ? year - 1 : year;
        for (const delta of [-120001, -120000, -1000, -1, 0, 1, 1000, 120000, 120001]) {
            const chart = await fromTime(utc(stamp + delta), offset);
            same(delta < 0 ? chart.jie.next : chart.jie.active, modelBoundary, 'half-open interval');
            same(chart.boundary.nearest, modelBoundary, 'nearest boundary');
            same(chart.boundary.signedDeltaMs, delta, 'boundary distance');
            same(chart.boundary.near, Math.abs(delta) <= 120000, 'boundary hint');
            solarNames(chart, delta < 0 ? beforeYear : year, delta < 0 ? beforeMonth : month);
            boundaryChecks++;
        }
        // Independent timestamps farther than the uncertainty window give
        // the same classification at each side of the AE reference too.
        solarNames(await fromTime(utc(Date.parse(ae) - 120000)), beforeYear, beforeMonth);
        solarNames(await fromTime(utc(Date.parse(ae) + 120000)), year, month);
    }
    same([rows.length, jplCount, boundaryChecks], [2436, 1836, 2412 * 9], 'astronomy coverage');
    return { terms: rows.length, jplCount, boundaryChecks, externalSideChecks: 2412 * 2, maxAeMs: maxAe, maxJplMs: maxJpl };
}

async function checkDays({ cycle, anchors }) {
    const uniqueDays = new Set(cycle.map(([, day]) => day));
    same(uniqueDays.size, 60, '60 day fixture');
    const xun = new Set();
    const seenStems = new Set();
    for (const [date, day] of [...cycle, ...anchors]) {
        const instant = date === '1899-12-31' ? ['1900-01-01T00:00:00Z', -300]
            : date === '2101-01-01' ? ['2100-12-31T23:59:59.999Z', 480] : [date + 'T12:00:00Z', 0];
        const answer = await fromTime(...instant);
        same(answer.civil.date, date, 'adjacent civil year');
        same(answer.pillars.day.name, day, date + ' sexagenary day');
        same(answer.dayBranch, day[1], date + ' day branch');
        const index = sexagenaryYears.indexOf(day);
        const first = sexagenaryYears[Math.floor(index / 10) * 10];
        xun.add(first);
        same(answer.xun, { start: first, voidBranches: [...voids[first[1]]] }, date + ' xun');
        const firstSpirit = godSequence.indexOf(starts[day[0]]);
        same(answer.sixSpirits.first, starts[day[0]], date + ' first spirit');
        same(answer.sixSpirits.lines, Array.from({ length: 6 }, (_, j) =>
            ({ position: j + 1, spirit: godSequence[(j + firstSpirit) % 6] })), date + ' six spirits');
        if (seenStems.has(day[0])) continue;
        seenStems.add(day[0]);
        const table = hourStems[['甲己', '乙庚', '丙辛', '丁壬', '戊癸'].findIndex(pair => pair.includes(day[0]))];
        for (const [i, branch] of [...hours].entries()) {
            const midnight = Date.parse(date + 'T00:00:00Z');
            for (const start of i === 0 ? [midnight - 3600000, midnight] : [midnight + (i * 2 - 1) * 3600000]) {
                const hour = await fromTime(utc(start));
                same(hour.pillars.day.name, day, 'hour/day agreement');
                same(hour.pillars.hour.name, table[i] + branch, 'hour pillar ' + utc(start));
            }
        }
    }
    same([xun.size, seenStems.size], [6, 10], 'daily rules coverage');
}

async function checkInputs() {
    const moments = [
        ['2024-02-10T14:59:59.999Z', 480, '甲辰', '乙亥'],
        ['2024-02-10T15:00:00Z', 480, '乙巳', '丙子'],
        ['2024-02-10T15:59:59Z', 480, '乙巳', '丙子'],
        ['2024-02-10T16:00:00Z', 480, '乙巳', '丙子'],
        ['2024-02-10T16:59:59.999Z', 480, '乙巳', '丙子'],
        ['2024-02-10T17:00:00Z', 480, '乙巳', '丁丑'],
    ];
    for (const [iso, offset, day, hour] of moments) {
        const answer = await fromTime(iso, offset);
        same(values(answer), ['甲辰', '丙寅', day, hour], '子初 ' + iso);
    }
    const offsets = [480, 60, 120, 0, -300, 345, -210, 840, -720];
    const expectedClock = ['00:15', '17:15', '18:15', '16:15', '11:15', '22:00', '12:45', '06:15', '04:15'];
    const replay = [];
    for (const [i, offset] of offsets.entries()) {
        const result = await fromTime('2024-12-31T16:15:00Z', offset);
        same(result.civil.date, [480, 840].includes(offset) ? '2025-01-01' : '2024-12-31', 'New Year civil date');
        same(result.civil.time.slice(0, 5), expectedClock[i], 'fixed offset');
        if (i) same(values(result).slice(0, 2), values(replay[0]).slice(0, 2), 'same absolute instant solar pillars');
        replay.push(result);
    }
    const wallBefore = await fromTime('2024-02-04T08:00:00Z', 60);
    const wallAfter = await fromTime('2024-02-04T09:00:00Z');
    same(wallBefore.civil.time, wallAfter.civil.time, 'same wall clock');
    same([wallBefore.pillars.year.name, wallAfter.pillars.year.name], ['癸卯', '甲辰'], 'different instant across Start of Spring');
    const zone = 'America/New_York';
    for (const [iso, offset, clock] of [
        ['2024-03-10T06:59:59Z', -300, '01:59:59.000'], ['2024-03-10T07:00:00Z', -240, '03:00:00.000'],
        ['2024-11-03T05:30:00Z', -240, '01:30:00.000'], ['2024-11-03T06:30:00Z', -300, '01:30:00.000'],
    ]) {
        const result = await fromTime(iso, offset, zone);
        same(result.civil.time, clock, 'DST wall clock');
        same(auditNajiaTimeZone(result.source).status, 'match', 'DST offset evidence');
        replay.push(result);
    }
    const conflict = await fromTime('2024-03-10T07:00:00Z', -300, zone);
    same(conflict.civil.time, '02:00:00.000', 'retain conflicting historical offset');
    same(auditNajiaTimeZone(conflict.source), { status: 'conflict', timeZone: zone, utcOffsetMinutes: -300, zoneOffsetSeconds: -14400 }, 'IANA conflict');
    same(conflict.civil.zoneStatus, 'saved_offset_iana_unverified', 'deterministic core status');
    replay.push(conflict);
    const unknown = await fromTime('2024-02-10T15:00:00Z', 0, 'Unknown/Zone');
    same(auditNajiaTimeZone(unknown.source).status, 'unknown_zone', 'unknown IANA');
    same(auditNajiaTimeZone(replay[0].source), { status: 'not_provided' }, 'missing IANA');
    same(auditNajiaTimeZone({ ...replay[0].source, timeZone: 'Asia/Shanghai' }).status, 'match', 'Asia/Shanghai');
    same(auditNajiaTimeZone({ ...replay[5].source, timeZone: 'Asia/Kathmandu' }).status, 'match', 'noninteger IANA');
    for (const chart of replay) {
        same(await computeNajiaTime(chart.source, { profileId: NAJIA_TIME_PROFILE_ID }), chart, 'repeat without mutation');
        same(JSON.parse(JSON.stringify(chart)), chart, 'JSON-safe');
    }

    const valid = { iso: '2024-02-10T00:00:00.123Z', utcOffsetMinutes: 0 };
    const badInputs = [
        [null, 'missing', 'MISSING_CAST_TIME'], [undefined, 'missing', 'MISSING_CAST_TIME'],
        [{ time: '2024/01/01 00:00' }, 'missing', 'MISSING_CAST_TIME'],
        [{ iso: valid.iso }, 'missing', 'MISSING_SAVED_OFFSET'],
        [[], 'invalid', 'INVALID_CAST_TIME'], ['2024-01-01', 'invalid', 'INVALID_CAST_TIME'],
        ...['2024-02-30T00:00:00Z', '1900-02-29T00:00:00Z', '2024-02-10T24:00:00Z',
            '2024-02-10T00:00:60Z', '2024-02-10T00:00:00+00:00', '', 1].map(iso =>
            [{ ...valid, iso }, 'invalid', 'INVALID_UTC_ISO']),
        ...[841, -841, '480', 1.5, Infinity, NaN].map(utcOffsetMinutes =>
            [{ ...valid, utcOffsetMinutes }, 'invalid', 'INVALID_SAVED_OFFSET']),
        [{ ...valid, timeZone: 'GMT+0800' }, 'invalid', 'INVALID_TIME_ZONE'],
        [{ ...valid, iso: '1899-12-31T23:59:59.999Z' }, 'out_of_range', 'OUTSIDE_VERIFIED_YEARS'],
        [{ ...valid, iso: '2101-01-01T00:00:00Z' }, 'out_of_range', 'OUTSIDE_VERIFIED_YEARS'],
        [valid, 'invalid', 'UNSUPPORTED_TIME_PROFILE', { profileId: 'v0' }],
        [valid, 'invalid', 'INVALID_TIME_OPTIONS', null],
    ];
    for (const [input, status, code, options] of badInputs) {
        const outcome = await computeNajiaTime(input, options);
        same([outcome.ok, outcome.status, outcome.error.code], [false, status, code], 'error ' + code);
        same(Object.keys(outcome), ['ok', 'status', 'error'], 'no partial chart');
    }
    return { badInputs: badInputs.length, replay };
}

export async function checkTimeMatrix({ jieReference, dayReference }) {
    const originalDate = globalThis.Date;
    const oldRandom = Math.random;
    const cryptoDescriptor = Object.getOwnPropertyDescriptor(crypto, 'getRandomValues');
    const forbidden = [];
    const block = name => {
        forbidden.push(name);
        throw new Error('Disallowed test call: ' + name);
    };
    globalThis.Date = class extends originalDate {
        constructor(...args) {
            if (!args.length) block('current time without arguments');
            super(...args);
        }
        static now() { return block('current time Date.now'); }
    };
    Math.random = () => block('Math.random');
    Object.defineProperty(crypto, 'getRandomValues', { configurable: true, value: () => block('Web Crypto') });
    try {
        const terms = await checkTerms(jieReference);
        await checkDays(dayReference);
        const inputs = await checkInputs();
        same(forbidden, [], 'no clock or random input');
        return { terms, days: 60, anchors: dayReference.anchors.length, ...inputs };
    } finally {
        globalThis.Date = originalDate;
        Math.random = oldRandom;
        if (cryptoDescriptor) Object.defineProperty(crypto, 'getRandomValues', cryptoDescriptor);
        else delete crypto.getRandomValues;
    }
}
