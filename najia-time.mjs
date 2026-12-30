export const NAJIA_TIME_PROFILE_ID = 'jingfang-najia-time-v1';
export const NAJIA_TIME_LIMITS = Object.freeze({ fromUtcYear: 1900, throughUtcYear: 2100, boundarySeconds: 120 });

const minuteMs = 60_000;
const dayMs = 86_400_000;
const stems = '甲乙丙丁戊己庚辛壬癸';
const branches = '子丑寅卯辰巳午未申酉戌亥';
const spirits = ['青龙', '朱雀', '勾陈', '腾蛇', '白虎', '玄武'];
const firstSpiritByStem = [0, 0, 1, 1, 2, 3, 4, 4, 5, 5];
// Gregorian 2000-01-01 = 戊午 (54, starting at 甲子 = 0).
const dayAnchor = Date.UTC(2000, 0, 1);
const dayAnchorIndex = 54;
const utcPattern = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z$/;
const failure = (status, code, field = null) => ({ ok: false, status, error: { code, field } });
const modulo = (value, length) => ((value % length) + length) % length;

function pillar(stemIndex, branchIndex) {
    const stem = stems[stemIndex % stems.length];
    const branch = branches[branchIndex % branches.length];
    return { stem, branch, name: stem + branch };
}

function readTime(startedAt) {
    if (startedAt == null) return failure('missing', 'MISSING_CAST_TIME');
    if (typeof startedAt !== 'object' || Array.isArray(startedAt)) {
        return failure('invalid', 'INVALID_CAST_TIME');
    }
    const { iso, utcOffsetMinutes, timeZone = null } = startedAt;
    if (iso == null) return failure('missing', 'MISSING_CAST_TIME', 'iso');
    const parts = typeof iso === 'string' && utcPattern.exec(iso);
    if (!parts) return failure('invalid', 'INVALID_UTC_ISO', 'iso');
    const canonical = parts[1] + '.' + (parts[2] ?? '').padEnd(3, '0') + 'Z';
    const instant = new Date(canonical);
    const timestamp = instant.getTime();
    if (!Number.isFinite(timestamp) || instant.toISOString() !== canonical) {
        return failure('invalid', 'INVALID_UTC_ISO', 'iso');
    }
    if (utcOffsetMinutes == null) return failure('missing', 'MISSING_SAVED_OFFSET', 'utcOffsetMinutes');
    if (!Number.isInteger(utcOffsetMinutes) || Math.abs(utcOffsetMinutes) > 14 * 60) {
        return failure('invalid', 'INVALID_SAVED_OFFSET', 'utcOffsetMinutes');
    }
    // IANA names are retained as evidence. Historical offsets never depend
    // on the runtime tzdb. auditNajiaTimeZone performs a separate TZDB check.
    if (timeZone !== null && (typeof timeZone !== 'string' ||
        !/^[A-Za-z][A-Za-z0-9_+./-]*$/.test(timeZone) || /^GMT[+-]/.test(timeZone))) {
        return failure('invalid', 'INVALID_TIME_ZONE', 'timeZone');
    }
    const utcYear = instant.getUTCFullYear();
    if (utcYear < NAJIA_TIME_LIMITS.fromUtcYear || utcYear > NAJIA_TIME_LIMITS.throughUtcYear) {
        return failure('out_of_range', 'OUTSIDE_VERIFIED_YEARS', 'iso');
    }
    return {
        timestamp, utcYear, source: { iso, utcOffsetMinutes: utcOffsetMinutes || 0, timeZone },
    };
}

function findSeason(jieInYear, utcYear, timestamp) {
    const terms = jieInYear(utcYear);
    const index = terms.findIndex(term => term.timestamp > timestamp);
    const active = index === 0 ? jieInYear(utcYear - 1).at(-1) : terms[(index < 0 ? terms.length : index) - 1];
    const next = index < 0 ? jieInYear(utcYear + 1)[0] : terms[index];
    if (!(active.timestamp <= timestamp && timestamp < next.timestamp)) throw new Error('Missing Jie boundary');
    return { active, next };
}

const dayText = date => date.toISOString().slice(0, 10);
const termOutput = ({ name, timestamp }) => ({ name, utcIso: new Date(timestamp).toISOString() });

function calculate(time, calendar) {
    const { timestamp, utcYear, source } = time;
    const { active, next } = findSeason(calendar.jieInYear, utcYear, timestamp);
    const solarYear = active.month === 1 ? active.year - 1 : active.year;
    const yearIndex = modulo(solarYear - 1984, 60); // 1984 立春 starts 甲子.
    const monthIndex = modulo(active.month - 2, 12); // 寅 starts at 立春.
    const year = pillar(yearIndex, yearIndex);
    const month = pillar((yearIndex % 10 % 5) * 2 + 2 + monthIndex, 2 + monthIndex);

    const wall = timestamp + source.utcOffsetMinutes * minuteMs;
    const civilClock = new Date(wall);
    const hourOfDay = civilClock.getUTCHours();
    const effectiveDate = new Date(wall + (hourOfDay === 23 ? dayMs : 0));
    const dayIndex = modulo(Math.floor((effectiveDate.getTime() - dayAnchor) / dayMs) + dayAnchorIndex, 60);
    const day = pillar(dayIndex, dayIndex);
    const hourBranch = Math.floor((hourOfDay + 1) / 2) % 12;
    const hour = pillar((dayIndex % 10 % 5) * 2 + hourBranch, hourBranch);
    const firstSpirit = firstSpiritByStem[dayIndex % 10];
    const xunStart = Math.floor(dayIndex / 10) * 10;
    const lastBoundaryMs = timestamp - active.timestamp;
    const nextBoundaryMs = next.timestamp - timestamp;
    const nearest = lastBoundaryMs <= nextBoundaryMs ? active : next;
    const signedDeltaMs = timestamp - nearest.timestamp;
    return {
        ok: true,
        status: 'complete',
        profileId: NAJIA_TIME_PROFILE_ID,
        calendarAlgorithm: calendar.SOLAR_TERM_ALGORITHM,
        source,
        civil: {
            date: dayText(civilClock),
            time: civilClock.toISOString().slice(11, -1),
            effectiveDay: dayText(effectiveDate),
            zoneStatus: source.timeZone === null ? 'not_provided' : 'saved_offset_iana_unverified',
        },
        pillars: { year, month, day, hour },
        monthBranch: month.branch,
        dayBranch: day.branch,
        xun: { start: pillar(0, xunStart).name, voidBranches: [branches[(xunStart + 10) % 12], branches[(xunStart + 11) % 12]] },
        sixSpirits: {
            first: spirits[firstSpirit],
            lines: Array.from({ length: 6 }, (_, i) => ({ position: i + 1, spirit: spirits[(firstSpirit + i) % 6] })),
        },
        jie: { active: termOutput(active), next: termOutput(next) },
        boundary: {
            near: Math.abs(signedDeltaMs) <= NAJIA_TIME_LIMITS.boundarySeconds * 1000,
            thresholdSeconds: NAJIA_TIME_LIMITS.boundarySeconds,
            nearest: termOutput(nearest),
            signedDeltaMs,
        },
        basis: { solarYear, monthIndexFromYin: monthIndex, dayCycleIndex: dayIndex, dayRollover: '23:00' },
    };
}

/** Read the original history startedAt record. All calculation uses explicit UTC and stored offset. */
export async function computeNajiaTime(startedAt, options = {}) {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
        return failure('invalid', 'INVALID_TIME_OPTIONS', 'profileId');
    }
    const { profileId = NAJIA_TIME_PROFILE_ID } = options;
    if (profileId !== NAJIA_TIME_PROFILE_ID) return failure('invalid', 'UNSUPPORTED_TIME_PROFILE', 'profileId');
    const time = readTime(startedAt);
    if (!time.source) return time;
    let calendar;
    try {
        calendar = await import('./najia-time-terms.mjs');
    } catch {
        return failure('unavailable', 'CALENDAR_RESOURCE_UNAVAILABLE');
    }
    try {
        return calculate(time, calendar);
    } catch {
        return failure('unavailable', 'CALENDAR_COMPUTATION_FAILED');
    }
}

/** Optional advisory against the current host TZDB. Never changes the chart or the saved record. */
export function auditNajiaTimeZone(startedAt) {
    const time = readTime(startedAt);
    if (!time.source) return time;
    const { timeZone, utcOffsetMinutes } = time.source;
    if (timeZone === null) return { status: 'not_provided' };
    try {
        const tz = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'longOffset' })
            .formatToParts(new Date(time.timestamp)).find(part => part.type === 'timeZoneName')?.value;
        const numeric = /^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(tz ?? '');
        if (tz !== 'GMT' && !numeric) return { status: 'unverified', timeZone, utcOffsetMinutes };
        const zoneOffsetSeconds = numeric
            ? (numeric[1] === '-' ? -1 : 1) * (Number(numeric[2]) * 3600 + Number(numeric[3]) * 60 + Number(numeric[4] ?? 0))
            : 0;
        return {
            status: zoneOffsetSeconds === utcOffsetMinutes * 60 ? 'match' : 'conflict',
            timeZone, utcOffsetMinutes, zoneOffsetSeconds,
        };
    } catch (error) {
        return { status: error instanceof RangeError ? 'unknown_zone' : 'unverified', timeZone, utcOffsetMinutes };
    }
}
