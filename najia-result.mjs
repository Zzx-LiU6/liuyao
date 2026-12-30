const positions = ['初爻', '二爻', '三爻', '四爻', '五爻', '上爻'];
const timeErrors = {
    MISSING_CAST_TIME: '原始起卦时间未记录',
    MISSING_SAVED_OFFSET: '原始记录缺少 UTC 偏移',
    OUTSIDE_VERIFIED_YEARS: '原始起卦时间超出支持范围（UTC 1900–2100 年）',
    CALENDAR_RESOURCE_UNAVAILABLE: '历法资源加载失败',
    CALENDAR_COMPUTATION_FAILED: '历法计算失败',
    TIME_MODULE: '时间模块加载失败',
    TIME_COMPUTATION: '时间排盘执行失败',
};

const palaceLabel = chart => `${chart.palace}宫${chart.palaceElement} · ${chart.category}`;
const chartLabel = chart => `${chart.name} · ${palaceLabel(chart)}`;
const lineLabel = line => `${line.relation} ${line.stem}${line.branch}${line.element}`;
const lineText = line => `${line.yinYang === '阳' ? '━━━━━' : '━ ━'} ${line.yinYang} · ${lineLabel(line)}`;

function timeInfo(time, zone) {
    if (!time) return { fields: [], notes: ['正在计算时间排盘…'] };
    if (!time.ok) {
        return { fields: [], notes: [`${timeErrors[time.error.code] ?? '原始起卦时间或时区字段无效'}。四柱、月建、日辰、旬空及六神不可用。`] };
    }
    const fields = [['年柱', time.pillars.year.name], ['月柱', time.pillars.month.name],
        ['日柱', time.pillars.day.name], ['时柱', time.pillars.hour.name], ['月建', time.monthBranch],
        ['日辰', time.dayBranch], ['旬空', time.xun.voidBranches.join('、')]];
    const notes = [];
    if (time.boundary.near) {
        notes.push(`接近${time.boundary.nearest.name}交节（前后 120 秒）。本盘按固定历法计算，临界附近不同历法可能出现差异。`);
    }
    if (zone?.status === 'conflict') {
        notes.push(`保存偏移与 ${zone.timeZone} 的时区规则不一致，本盘沿用原记录偏移。`);
    } else if (zone?.status === 'unknown_zone' || zone?.status === 'unverified') {
        notes.push('时区标识无法核对，本盘沿用原记录偏移。');
    }
    return { fields, notes };
}

function castingTimeLabel(time) {
    const { utcOffsetMinutes, timeZone } = time.source;
    const offset = Math.abs(utcOffsetMinutes);
    const hh = String(Math.floor(offset / 60)).padStart(2, '0');
    const mm = String(offset % 60).padStart(2, '0');
    const clock = time.civil.time.replace(/\.000$/, '');
    return `起卦时间：${time.civil.date} ${clock}（${timeZone ? timeZone + '，' : ''}UTC${utcOffsetMinutes < 0 ? '-' : '+'}${hh}:${mm}）`;
}

export function buildNajiaView(record, chart, time, zone) {
    const { base, changed, movingPositions } = chart;
    const rows = [...base.lines].reverse().map(line => ({
        position: line.position,
        label: positions[line.position - 1],
        spirit: time?.ok ? time.sixSpirits.lines[line.position - 1].spirit : '',
        base: line,
        changed: changed?.lines[line.position - 1],
        hidden: base.hidden.filter(hidden => hidden.flyPosition === line.position),
    }));
    return {
        question: record.question,
        castingTime: time?.ok ? castingTimeLabel(time) : record.castingTime,
        legacyNote: record.legacy ? '旧记录 · 按当前规则新排' : '',
        profile: record.profile,
        base: chartLabel(base),
        headings: [base, ...(changed ? [changed] : [])].map((item, index) => ({
            name: `${index ? '变卦' : '本卦'}　${item.name}`, palace: palaceLabel(item),
        })),
        changed: changed ? chartLabel(changed) : '',
        relationBasis: changed ? `变卦六亲沿用本卦${base.palace}宫${base.palaceElement}为基准。` : '',
        moving: movingPositions.length ? movingPositions.map(position => positions[position - 1]).join('、') : '无（静卦）',
        timing: timeInfo(time, zone),
        rows,
    };
}

function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
}

function lineDetails(line, hidden = false) {
    const details = element('div', '', hidden ? 'najia-line-details najia-hidden-spirit' : 'najia-line-details');
    details.append(element('span', hidden ? '伏神 ' + line.relation : line.relation), document.createTextNode(' '),
        element('span', line.stem + line.branch + line.element));
    return details;
}

function yaoCell(line, showMarker) {
    const field = element('td', '', line.moving ? 'najia-cell najia-moving' : 'najia-cell');
    const head = element('div', '', 'najia-line-head');
    const glyph = element('span', '', `najia-glyph${line.yinYang === '阴' ? ' is-yin' : ''}`);
    glyph.setAttribute('aria-hidden', 'true');
    head.append(glyph, element('span', `${line.yinYang}爻`, 'sr-only'));
    if (showMarker && line.marker) head.append(element('span', line.marker, 'najia-mark'));
    if (line.moving) head.append(element('span', '动爻', 'najia-motion'));
    field.append(head, lineDetails(line));
    return field;
}

export function renderNajia(view) {
    const fragment = document.createDocumentFragment();
    const timing = element('section', '', 'najia-time');
    const title = element('h3', '时间排盘');
    title.id = 'najiaTimeHeading';
    timing.setAttribute('aria-labelledby', title.id);
    timing.append(title);
    if (view.timing.fields.length) {
        const grid = element('dl', '', 'najia-pillars');
        for (const [label, value] of view.timing.fields) {
            const item = element('div');
            item.append(element('dt', label), element('dd', value));
            grid.append(item);
        }
        timing.append(grid);
    }
    for (const note of view.timing.notes) timing.append(element('p', note, 'najia-note'));
    fragment.append(timing);

    const table = element('table', '', 'najia-table');
    table.append(element('caption', '六爻排盘'));
    const head = table.createTHead().insertRow();
    const position = element('th', '爻位', 'najia-position');
    position.scope = 'col';
    head.append(position);
    for (const { name, palace } of view.headings) {
        const th = element('th', name);
        th.scope = 'col';
        th.append(element('span', palace, 'najia-palace'));
        head.append(th);
    }
    const body = table.createTBody();
    for (const row of view.rows) {
        const tr = body.insertRow();
        const label = element('th', row.label, 'najia-position');
        label.scope = 'row';
        if (row.spirit) label.append(element('span', row.spirit, 'najia-spirit'));
        const main = yaoCell(row.base, true);
        for (const hidden of row.hidden) {
            main.append(lineDetails(hidden, true));
        }
        tr.append(label, main);
        if (row.changed) tr.append(yaoCell(row.changed, false));
    }
    fragment.append(table, element('p', `动爻　${view.moving}`, 'najia-note'));
    if (view.relationBasis) fragment.append(element('p', view.relationBasis, 'najia-note'));
    if (view.legacyNote) fragment.append(element('p', view.legacyNote, 'najia-note'));
    const rules = element('details', '', 'najia-rules');
    rules.append(element('summary', '排盘规则'), element('p', '立春换年，十二节换月，23:00 子初换日。'),
        element('p', `静态规则 ${view.profile.staticId}`), element('p', `时间规则 ${view.profile.timeId}`));
    fragment.append(rules);
    return fragment;
}

export function formatNajiaText(view) {
    const text = ['【纳甲六爻排盘】', `问题：${view.question}`, view.castingTime];
    if (view.legacyNote) text.push(view.legacyNote);
    if (view.timing.fields.length) text.push(view.timing.fields.map(([label, value]) => `${label} ${value}`).join('　'));
    text.push(...view.timing.notes, '', `本卦：${view.base}`);
    if (view.changed) text.push(`变卦：${view.changed}`, view.relationBasis);
    text.push(`动爻：${view.moving}`, '');
    for (const row of view.rows) {
        const label = row.spirit ? `${row.label} ${row.spirit}` : row.label;
        const marker = row.base.marker ? ` · ${row.base.marker}` : '';
        const moving = row.base.moving ? ' · 动爻' : '';
        const hidden = row.hidden.map(line => `；伏神 ${lineLabel(line)}`).join('');
        const transformed = row.changed ? ` ｜ 变 ${lineText(row.changed)}${moving}` : '';
        text.push(`${label}：${lineText(row.base)}${marker}${moving}${hidden}${transformed}`);
    }
    text.push('', `静态规则：${view.profile.staticId}`, `时间规则：${view.profile.timeId}`);
    return text.join('\n');
}
