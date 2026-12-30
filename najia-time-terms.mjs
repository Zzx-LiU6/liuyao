import { SolarTerm } from './vendor/tyme4ts/index.mjs';

// Tyme's odd indices are the twelve Jie, starting with 小寒 in January.
// Its precise SolarTime represents UTC+08:00, regardless of the host zone.
export const SOLAR_TERM_ALGORITHM = 'tyme4ts@1.5.7/precise-jie-utc+08:00';
const cache = new Map();

export function jieInYear(year) {
    if (!cache.has(year)) {
        const terms = Array.from({ length: 12 }, (_, i) => {
            const term = SolarTerm.fromIndex(year, 2 * i + 1);
            const time = term.getJulianDay().getSolarTime();
            const month = i + 1;
            const timestamp = Date.UTC(time.getYear(), time.getMonth() - 1, time.getDay(),
                time.getHour() - 8, time.getMinute(), time.getSecond());
            if (!term.isJie() || time.getYear() !== year || time.getMonth() !== month || !Number.isFinite(timestamp)) {
                throw new Error('Invalid Jie from Tyme');
            }
            return Object.freeze({ name: term.getName(), year, month, timestamp });
        });
        cache.set(year, Object.freeze(terms));
    }
    return cache.get(year);
}
