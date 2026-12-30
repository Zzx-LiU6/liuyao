# R4-C｜历法验证、时间适配与时间排盘引擎

**工程验收 B，可进入 R4-D 接线。** 冻结规则已实现，Node 和 Chromium 均通过日序、四柱、节气边界与历史回放测试。证据分开评级。天文交节有独立星历对照，UTC 1900–2100 年经过全十二节的模型比较，其中 1900–2052 年另有 JPL DE421 对照。该范围是当前版本的工程支持窗口，未来 UTC 和全范围实测秒级精度没有保证。正式发布前需在 R4-D/E 验证页面接线、目标移动浏览器及生产静态托管。

## 1. Git 基线及变更

当前分支为 `main`。开工时 HEAD、本地 `origin/main` 与 GitHub API 读取的远端 `main` 均为 `50507e7a1bbdcf5dc82c41551be7cd0a4a49645b`。工作区已有 R4-A、R4-B1 与 R4-B 未跟踪文件，均保留。已跟踪文件相对 HEAD 无差异，工作区仍有未跟踪的各轮交付。

现有 `captureCastingTime` 在确认起卦时保存 `{iso, utcOffsetMinutes, timeZone}`。历史恢复继续使用 `entry.startedAt`，旧版保存时间仍由原界面单独展示。R4-C 接口接收 `startedAt`，不改现有起卦流程。 [起卦时间保存](../../app.js#L206) · [历史恢复](../../app.js#L336) · [时间相关既有浏览器测试](../../tests/r1-browser-audit.cjs#L754) · [冻结规则](R4-B1-static-contract.md)

| 新增文件 | 用途 |
| --- | --- |
| [najia-time.mjs](../../najia-time.mjs) | 业务计算、时间校验、可选时区审计与故障边界。 |
| [najia-time-terms.mjs](../../najia-time-terms.mjs) | 精确交节适配、UTC 转换、按年复用只读节表。 |
| [vendor/tyme4ts/index.mjs](../../vendor/tyme4ts/index.mjs) · [LICENSE](../../vendor/tyme4ts/LICENSE) · [来源与锁定信息](../../vendor/tyme4ts/package-lock-info.json) | 原包浏览器 ESM、原始 MIT 许可证、发布 tarball 完整性及入口哈希。 |
| [交节独立参考](../../tests/fixtures/r4-c/jie-reference.csv) · [干支日参考](../../tests/fixtures/r4-c/day-reference.json) | 2436 条独立节气参考及 60 日循环和 15 个边界日期。生产不读取这些夹具。 |
| [tests/r4-c-time-matrix.mjs](../../tests/r4-c-time-matrix.mjs) · [tests/r4-c-time-audit.mjs](../../tests/r4-c-time-audit.mjs) | Node 与 Chromium 共享的验收矩阵、HTTP 与离线及故障测试。 |
| [本报告](R4-C-time-engine.md) | 选择依据、接口及验证结果。 |

## 2. 历法锁定与静态资源

锁定 npm 发布的 **tyme4ts 1.5.7**，SHA-512 与 npm 元数据一致。MIT 版权归 6tail（2024），发布清单无运行依赖。本轮提取的 `dist/lib/index.mjs` 与 R4-A 留存的 1.5.7 字节相同，未升级或降级。先在临时目录验证包内容、API 与交节数据，验证后复制原始 ESM 和许可证。使用 `SolarTerm.fromIndex(year, index)` 及 `getJulianDay().getSolarTime()`，库的精确太阳时入口返回北京时间钟面。十二个奇数索引对应一月小寒至十二月大雪。钟面显式减八小时转 UTC，既不借助设备默认时区，也不使用库的干支柱默认值。 [npm 固定发布](https://www.npmjs.com/package/tyme4ts/v/1.5.7) · [R4-A 选型](R4-A-najia-research.md#5-历法技术选型)

| 运行文件 | 原始字节 | gzip 字节 |
| --- | ---: | ---: |
| `najia-time.mjs` | 8,367 | 3,131 |
| `najia-time-terms.mjs` | 1,124 | 594 |
| `vendor/tyme4ts/index.mjs` | 295,170 | 80,392 |
| 合计，各文件独立压缩 | 304,661 | 84,117 |

统计使用 `wc -c` 与 `gzip -nc`，不计测试夹具、运行时未加载的说明与许可证。通过同源静态 HTTP、JavaScript MIME 和相对路径原生导入，无构建、CDN、历法 API 或后端。Chromium 实测先加载本地资源，再切离线运行全矩阵。全新浏览器离线且没有本地资源时，调用方需走资源缺失分支。当前页面还未引用模块，也未变更静态发布清单；R4-D 接线时需将三个运行文件及许可证和锁定信息纳入正式发布，并在生产托管环境检查 MIME 与缓存配置。

## 3. 时间接口及规则

`await computeNajiaTime(startedAt, { profileId: 'jingfang-najia-time-v1' })`。可省略第二参数，使用固定默认版本。输入 `iso` 接受四位年、以 `Z` 结束、含秒与可选 1–3 位小数的 UTC 时间。使用严格往返校验，拒绝无效公历日期、闰秒表示和非 UTC 格式。`utcOffsetMinutes` 必须为整数，东正西负，限实际民用上界 ±14 小时。`timeZone` 可为空或省略。没有可信原始时间或保存偏移时，不从旧 `time` 字段或当前时间补值。

成功为 `{ ok:true, status:'complete', profileId, calendarAlgorithm, source, civil, pillars, monthBranch, dayBranch, xun, sixSpirits, jie, boundary, basis }`。

| 字段 | 内容 |
| --- | --- |
| `profileId/calendarAlgorithm` | `jingfang-najia-time-v1` 与 `tyme4ts@1.5.7/precise-jie-utc+08:00`。 |
| `source`、`civil` | 原始 `iso`、保存偏移与可选 IANA；民用 `date`、毫秒 `time`、用于日柱的 `effectiveDay`，及 `zoneStatus`。 |
| `pillars` | `year/month/day/hour`，每柱含 `stem/branch/name`。 |
| `monthBranch/dayBranch` | 月建、日辰各自的地支。 |
| `xun`、`sixSpirits` | 旬首 `start` 及两支 `voidBranches`，六神 `first` 与 `lines:[{position,spirit}]`，初爻至上爻。 |
| `jie`、`boundary` | 当前节与下一节，分别含名称及 UTC ISO。临界信息含 `near`、`thresholdSeconds`、最近节和 `signedDeltaMs`（输入减交节，负数为交节前）。 |
| `basis` | 立春口径的 `solarYear`、寅月为零的 `monthIndexFromYin`、甲子为零的 `dayCycleIndex` 与 `dayRollover:'23:00'`。 |

失败为 `{ok:false,status,error:{code,field}}`，不返回半张时间盘。状态含 `missing`（`MISSING_CAST_TIME`、`MISSING_SAVED_OFFSET`）、`invalid`（输入形状、时间戳、偏移、时区形状、版本或选项不合法）、`out_of_range`（`OUTSIDE_VERIFIED_YEARS`）、`unavailable`（`CALENDAR_RESOURCE_UNAVAILABLE` 或 `CALENDAR_COMPUTATION_FAILED`）。

**IANA 兼容约定。** 纯计算优先读 UTC 和保存偏移。即使提供 IANA，纯计算也不读宿主时区数据库，成功响应标记 `saved_offset_iana_unverified`；缺 IANA 为 `not_provided`。R4-D 应另调同步 `auditNajiaTimeZone(startedAt)`，以显式 IANA 向宿主 TZDB 查该时刻偏移，得到 `match`、`conflict`、`unknown_zone`、`unverified` 或 `not_provided`。冲突返回保存偏移分钟与 TZDB 偏移秒作为证据，最早年代出现不足一分钟的历史偏移也不会静默取整改档。该附加诊断可能随浏览器 TZDB 版本不同而改变，确定的四柱输出仍按捕获的偏移回放。

- **年、月** 取绝对时间。按 `[当前节, 下一节)` 使用十二节，立春进入新干支年，寅月从立春起算。年干按五虎遁给寅月天干，再依月序推进，不用公历月初或农历初一。
- **日、时** 取固定偏移民用钟面。23:00:00.000 起日序加一天，跨闰日及年末使用公历毫秒值。日柱以 2000-01-01 戊午为锚点独立推算。子时为 23:00 至次日 00:59:59.999，时干按五鼠遁使用已经换日的日干。例如北京时间 2024-02-10 22:59:59.999 为甲辰日、乙亥时，23:00 起为乙巳日、丙子时。
- **旬空、六神** 从同一最终日序确定。每十日一旬，旬尾之后的两地支为空。六神按甲乙青龙、丙丁朱雀、戊勾陈、己腾蛇、庚辛白虎、壬癸玄武起初爻，循环至上爻。

## 4. 交节证据与支持范围

**工程支持窗口**为 UTC `[1900-01-01T00:00:00.000Z, 2101-01-01T00:00:00.000Z)`，两端允许保存偏移产生相邻民用日期。邻年 1899、2101 也纳入节表核对。所有受支持年份全十二节都与独立天文算法比较，其中 1900–2052 年有 DE421 第二天文来源。按距最近节 **±120 秒（含端点）**提示临界。取整到两分钟是为了涵盖全范围观测最大差 62.355 秒及模型、时标和时间来源偏差，同时便于解释。临界栏仍按照确定的模型时刻给出排盘。120 秒是提醒窗口，无普适误差保证。原 R4-A 的 60 秒是候选阈值；本轮 2098 年立春有一条大于 60 秒，未宣称满足全段 60 秒。

| 对照 | 覆盖 | Tyme 减参考，秒 | 绝对差 P50 / P95 / P99 / 最大，秒 |
| --- | ---: | --- | --- |
| Astronomy Engine 2.1.19（含邻年） | 1899–2101，2436 项 | −51.829 至 +62.355 | 10.416 / 31.602 / 42.914 / 62.355 |
| Astronomy Engine 2.1.19（支持窗口） | 1900–2100，2412 项 | −51.829 至 +62.355 | 10.416 / 31.394 / 42.469 / 62.355 |
| Skyfield 1.54 + JPL DE421 | 1900–2052，1836 项 | −8.051 至 +2.711 | 0.618 / 2.181 / 4.855 / 8.051 |
| lunar-javascript 1.8.3 | 1899–2101，2436 项 | 整秒钟面全部一致 | 0 / 0 / 0 / 0 |

最大 AE 差在 2098 年立春，Tyme 输出 `2098-02-03T07:29:00Z`，AE 为 `07:27:57.645Z`。最小有符号差在 2003 年立春。1900、1904、2000、2024、2026、2100 各年的最大绝对差依次为 17.774、28.323、19.901、21.910、41.055、34.151 秒。另核对整个支持窗口每个独立 AE 参考时刻的前后各 120 秒，共 4824 项，均得到对应年、月柱。秒级输出是模型分辨率。

- **A · 独立时间及天文参考**。CSV 的 AE 列取固定 2.1.19 的 `SearchSunLongitude`。从各 Gregorian 月首 UTC 起搜索 12 天，小寒目标 285°，每月推进 30°。地心视太阳黄经。第二组由 Skyfield 1.54（隔离 Python 环境）读取 skyfield-data 7.0.0 的 JPL DE421。在每个 AE 交节前后 0.02 TT 日先验证根两侧符号，再将 `earth.at(t).observe(sun).apparent().frame_latlon(ecliptic_frame)` 的视黄经二分 22 次。1972 年前以 UT1 表示并在 CSV 单独标注；此后为 Skyfield 内置闰秒表给出的 UTC。AE 采用库的通用时间模型并输出 ISO 标签；历史 UTC/UT1 不能视为完全等价，未来闰秒未知。DE421 二次核查只覆盖到 2052 年。日柱另用独立的《Calendrical Calculations》`chinese-day-name` 口径，由 Python 公历 ordinal 和 RD 45 的一基六十序生成 60 日与 15 日期。 [AE 固定发布](https://www.npmjs.com/package/astronomy-engine/v/2.1.19) · [DE421 与 Skyfield](https://rhodesmill.org/skyfield/planets.html) · [skyfield-data 7.0.0](https://pypi.org/project/skyfield-data/7.0.0/) · [历法计算固定源码](https://github.com/EdReingold/calendar-code2/blob/e53c2d914cd3c12a216d04efbb612b98cc8b9808/calendar.l#L5558)
- **B · 历法库交叉**。使用 R4-A 留存的 lunar-javascript 1.8.3，读取每年六月实例的 `getJieQiTable`，检查条目确属同年，再以北京时间换 UTC。与 Tyme 同为 6tail 体系，一致性不能作为独立精度证明。香港天文台表及 USNO 接口本环境返回 403，未据其声明已核对。独立第二证据使用上面的 JPL 数据。 [R4-A 共同来源说明](R4-A-najia-research.md#5-历法技术选型)
- **C · 实现证据**。用 Tyme 锁定时刻专门测试区间逻辑及临界标记。每节检查前后 120.001、120、1 秒和 1 毫秒的适用点及交节瞬间，共 21,708 条边界断言；天文精度由上面独立参考另验。用同一个锁定库的时刻验证模型切换，不能替代天文真值。

溯源校验 SHA-256。AE 的 `astronomy.js` 为 `729c0ce37cc1a8096034a689039a5f04585ee8184177c638e8c74dec4fa3185a`，`de421.bsp` 为 `a20a7139da04cbc462454634918e9a9ca69127044e2cc9d4f9c16e238d2deedc`，固定 `calendar.l` 为 `642ad18fef302f401f9f8d19d9ecac3d0eff800acfdd57e19835e59470e23484`。CSV 只保存两个独立参考源的时间，测试由当前锁定 Tyme 实时计算差值。

## 5. 实际测试

| 项目 | 实际结果 |
| --- | --- |
| Node v24.22.3 | UTC、Europe/Paris、Pacific/Auckland 各自通过 2436 AE、1836 DE421、21,708 模型边界、4824 独立参考侧面测试、60 日循环、15 日期、24 个非法或失败输入。六旬、十日干、十二时辰全覆盖。 |
| Chromium 156.0.8078.79 | Asia/Tokyo、America/Los_Angeles 各自通过同一完整矩阵。先加载同源 ESM，再切离线。两个浏览器设置与三个 Node 进程的回放 JSON 指纹均相同。 |
| 固定偏移与历史 | UTC+8、+1、+2、0、−5、+05:45、−03:30 等偏移，以及 UTC 与民用日跨年、相同钟面不同绝对时刻、IANA 缺失及未知、纽约夏令时跳时和重复时刻均通过。IANA 冲突保留保存偏移，并可取得单独的冲突状态。 |
| 资源和隔离 | 模拟供应商模块 404 和模块计算抛错，均返回相应失败码且无半盘。缺时可在供应商模块不可用时正常返回。冻结输入、JSON 序列化、重复一致、无隐式当前时间与无随机调用的断言通过。 |
| 既有回归 | R1 核心 4242 通过、0 失败。R4-B1 夹具质量检查通过。R4-B Node、Chromium 各 4096 组通过，24,192 个变盘爻位验收通过。未重跑完整 R5 浏览器／动画专项；原 UI、动画、存储和调用链未改动。 |

    TZ=UTC R4_CHROMIUM_PATH=/usr/bin/chromium node tests/r4-c-time-audit.mjs --chromium
    TZ=Europe/Paris node tests/r4-c-time-audit.mjs
    TZ=Pacific/Auckland node tests/r4-c-time-audit.mjs
    node tests/r1-core-audit.cjs
    node tests/check-r4-b1-fixtures.cjs
    R4_CHROMIUM_PATH=/usr/bin/chromium node tests/r4-b-static-audit.cjs --chromium

## 6. 既有关键文件 SHA-256

开工时记下，验收时用 `sha256sum -c` 复核，全部相同。

    eeac73abf12e7eb136d3863992a8d39eab1f4556a65d67c63e3d15332a8314d8  docs/audits/R4-A-najia-research.md
    590bf7ed6c733ea9175d73bc4151c2f77f7581beb01b4943641cd5ae0ca46644  docs/audits/R4-B-static-engine.md
    3167b866a2ed331291af24e54b539c917fdab2eccb039400a08c61d56654433e  docs/audits/R4-B1-open-source-evaluation.md
    c9df9a72b7061028ca68c77856d963fb37e19ec11fe1d9a3009cb84b5bbdcbc7  docs/audits/R4-B1-static-contract.md
    fcba9ddd471232201e2e1685e07e2f39c9ee0f6b939cf789d0a056d3ce829aa2  docs/audits/R4-B1-static-rule-baseline.md
    08eb3063bb25308c2a0a3d1600a02f904a422867d9f745907041e8e685f3598e  najia-static.mjs
    2f61e73dee1678511274c1cf1bb51a5a02ba8814751137057e37cdc02be984f4  tests/r4-b-matrix.mjs
    9a7036149ad499d0678f2020ef296e11608b00f90aa2dad663fd36ab07c330ea  tests/r4-b-static-audit.cjs
    c36101d05ad4a577d248d1743604c7ce6a70aaa2873e882762ea7f0143418d45  app.js
    1a55f197932e41b7bc0f255d06b3d652bfcf309685587692c0dacab395f1b52d  tests/r1-browser-audit.cjs
    c42d299b68a92b4caffb451cbf5d14264667c466e57efc3bff42e2a4586c29f3  tests/r1-core-audit.cjs

## 7. R4-D 接线与未验证范围

R4-D 可将 `await computeNajiaTime(entry.startedAt, {profileId})` 与独立的 R4-B 静态结果组合。按当前结果请求身份处理异步回传。对于 `ok:true` 展示四柱、月建、日辰、旬空、六神及必要的临界提示；按需用 `auditNajiaTimeZone` 提示保存偏移与 TZDB 的冲突，不改记录。在原始时间缺失、无效、超范围、计算失败或连时间模块入口都无法加载时，保留完整静态盘并说明时间字段不可用。调用方不应回填当前时间，不能用旧保存时刻冒充起卦时刻。须保留规则版本和原始 `startedAt` 的权威性。

未实现手动指定时间、真太阳时及经度修正、正式展示或历史与复制集成。真实移动设备、Firefox/Safari、Cloudflare Pages 实际托管与全新离线安装未验证。2053–2100 仍需扩充可追溯长时段高精度外部对照后，才可作更强精度承诺。R4-B 的独立原典缺口仍列 R4-E。本轮未提交、推送、创建 PR、合并或部署。
