# R4-D｜双模式结果页与纳甲集成验收

**工程验收 B，可以进入 R4-E。** 简易和纳甲模式共享原始六爻和起卦时间。纳甲静态盘先显示，时间字段随后补齐。Chromium 的既有回归和新增验收均通过。Firefox、WebKit、移动真机及实际 Cloudflare Pages 托管仍待验证。R4-B 原典证据缺口与 R4-C 长期历法精度限制继续保留。

## 1. Git 基线与文件

开工时分支为 `main`，HEAD、本地 `origin/main`、GitHub API 所查远端 main 均为 `50507e7a1bbdcf5dc82c41551be7cd0a4a49645b`。原有 R4-A 至 R4-C 未跟踪成果保留。结束时下表四个既有文件有改动，本轮另增两个源代码／测试文件及本文。工作区未提交。 [R4-A 方案](R4-A-najia-research.md) · [冻结契约](R4-B1-static-contract.md) · [静态引擎验收](R4-B-static-engine.md) · [时间引擎验收](R4-C-time-engine.md)

| 文件 | 本轮变更 |
| --- | --- |
| [app.js](../../app.js) | 结果快照和视图状态、按需导入、规则版本映射、历史写入元数据及共享复制降级。 |
| [index.html](../../index.html) · [style.css](../../style.css) | 双模式标签、状态及重试入口、紧凑时间区及自适应六爻表，沿用既有铜币主题。 |
| [najia-result.mjs](../../najia-result.mjs) | 从两引擎结果生成共享视图模型、语义表格及纯文本。 |
| [docs/release-files.txt](../release-files.txt) | 增加七个正式文件路径，原 R5 项全部保留。 |
| [tests/r4-d-browser.cjs](../../tests/r4-d-browser.cjs) | 从独立静态发布目录运行的集成断言和截图采集。 |
| [本报告](R4-D-integration.md) | 验收结果、预览及证据索引。 |

## 2. 布局、引擎接线与历史

简易保留原有卦象摘要、爻画、复制卦象及 AI 平台选择。新结果和历史恢复均默认简易。手动或电子起卦完成后，纳甲视图只读取结果快照中的问题、原始时间、六爻和值版本。视图切换不会重新起卦、重播动画或写历史。

纳甲采用有表题及行列标题的语义表格。桌面和窄屏共用爻位、本卦、变卦布局，窄屏允许宫信息及伏神换行。六爻按上至初排列。六神置于爻位下，伏神置于对应本卦飞爻下，本卦标世应，两侧实际动位同时有文字。静卦省略变卦整列。时间区列四柱、月建、日辰与旬空，临界时显示 120 秒提醒及模型差异说明；保存偏移与 IANA 冲突时只提示，原始数据不变。规则详情可展开。

- 仅点击纳甲时导入展示模块与 R4-B，复用 `getBenGua/getBianGua/getDongYao` 适配，改变顺序只发生在展示层。静态盘完成后独立请求 R4-C。时间引擎使用原始 `startedAt` 与保存偏移，另读 `auditNajiaTimeZone` 给出提示。内部仍按初至上计算。
- 新记录沿用旧主键、30 条容量、问题、原始爻型、时间及既有字段，增加 `schemaVersion:1` 和 `najiaProfileId:'jingfang-najia-v1'`。稳定映射为静态 `jingfang-najia-static-v1` 加时间 `jingfang-najia-time-v1`。完整派生盘只缓存当前结果对象。
- 没有两个版本字段的旧记录显示「旧记录 · 按当前规则新排」，不批量迁移或回写绑定。未知或不完整的版本元数据回到简易并提示。缺时间、缺偏移、无效或超范围记录仍展示完整静态盘，时间字段明确不可用。旧保存时间继续只服务于原简易说明。

## 3. 复制与故障处理

纳甲使用与表格同一视图模型生成纯文本，含问题、原始起卦时间和偏移、时间字段或降级说明、本变卦及宫、动爻、六神、世应、伏神与双版本。沿用 R3 链路，Clipboard API 成功后确认，失败再尝试 `execCommand('copy') === true`，两者皆失败才选中文本供手动复制。纳甲不弹 AI 平台，简易原有话术和行为保留。

实际复制节选：

    【纳甲六爻排盘】
    起卦时间：2024-02-10 20:15:00（Asia/Shanghai，UTC+08:00）
    本卦：天山遁 · 乾宫金 · 二世
    变卦：风山渐 · 艮宫土 · 归魂
    变卦六亲沿用本卦乾宫金为基准。
    四爻 腾蛇：━━━━━ 阳 · 官鬼 壬午火 · 动爻 ｜ 变 ━ ━ 阴 · 父母 辛未土 · 动爻
    二爻 朱雀：━ ━ 阴 · 官鬼 丙午火 · 世；伏神 妻财 甲寅木 ｜ 变 ━ ━ 阴 · 官鬼 丙午火

[完整复制样本](../../../shared/r4-d/najia-example.txt)

新结果、历史切换与重置换掉当前结果对象。异步写界面前核对对象身份与当前模式；复制另核对最新请求。重复点击共享同一次模块加载与同一静态快照。静态模块／计算失败回到简易；时间模块、历法资源或计算失败保留静态盘。缺时、格式错误、超范围、时区冲突和临界提示分别处理。静态或时间入口 404 可手动以新 URL 重试一次请求，不自动循环。浏览器会在当前文档缓存失败的嵌套 ESM；若历法依赖加载失败，已保存结果提供「重新加载页面」，之后可从历史恢复，未保存结果可先复制静态盘，避免重载遗失。

## 4. 集成与回归实测

| 实际运行 | 结果 |
| --- | --- |
| 既有 R1 核心 | 4242 通过，0 失败。 |
| 既有浏览器回归 | Chromium 79/79。覆盖时间、历史、复制、异步、可访问性、加载、署名及存储失败，旧断言原样保留。 |
| 新增 R4-D | Chromium 156.0.8078.79，12/12。覆盖五种宽度、键盘切换及焦点、全部指定历史和主要故障分支、两级复制降级。初次编写断言时，复制文本已显示六神，旧正则遗漏该字段导致一次测试断言失败；更正后整套复跑通过。 |
| 冻结 R4-B1 / R4-B | 夹具质量检查通过。Node 与 Chromium 各通过 4096 组、24,192 个变盘爻位。 |
| 冻结 R4-C | Node 与 Chromium 通过 2436 个 AE、1836 个 DE421 对照、21,708 个模型边界和历史回放矩阵。离线加载及两种故障注入通过。 |
| R5 | 13 个相关集成案例通过。包括七种降级路径、投掷／落定／揭示时取消、恢复历史、低动态和资源重试。另选原 80 项矩阵的前 12 项，按 1280px 与 320px 各连续六次 3D 投掷，12/12 通过，涵盖八种币面组合；其余 68 项本轮未重复运行。 |

响应式验证宽度为 320、375、390、768、1280px。测试检查页面宽度、列边界、单元格内容边界及动盘字段；静盘单列和多伏均另验。键盘验证切换、焦点与手动复制回退。表头、行头、爻画语义与文字标记在实际页面中可检查。Firefox/WebKit 启动尝试报告 Playwright 浏览器二进制缺失。真机、屏幕阅读器人工以及实际 Cloudflare Pages 未验证。

    node tests/r1-core-audit.cjs
    node tests/r1-browser-audit.cjs
    node tests/check-r4-b1-fixtures.cjs
    R4_CHROMIUM_PATH=/usr/bin/chromium node tests/r4-b-static-audit.cjs --chromium
    TZ=UTC R4_CHROMIUM_PATH=/usr/bin/chromium node tests/r4-c-time-audit.mjs --chromium
    R4_D_URL=http://127.0.0.1:3017/ node tests/r4-d-browser.cjs
    R5_C_URL=http://127.0.0.1:3017/ node tests/r5-c-browser.cjs
    R5_C_URL=http://127.0.0.1:3017/ R5_C_WORKERS=2 R5_C_CASES=0,1,2,3,4,5,6,7,8,9,10,11 node tests/r5-c-browser.cjs --matrix

## 5. 发布闭包与实际预览

按清单复制 **24 个文件**至独立静态目录 `/workspace/scratch/r4-d-release`，逐一核对与工作区字节相同，并在该目录实际运行集成测试。相对路径定位正确，ESM 响应为 `text/javascript`，Chromium 观测非同源请求为零。首次打开简易结果未请求任何纳甲或 Tyme 模块。正常纳甲在同源加载展示、静态、时间、节气适配和 Tyme 五个 ESM。许可证和锁定信息随发布，运行时不请求。截图、测试夹具及脚本不在清单内。

| 加载范围 | 新增原始字节 | gzip（各文件独立） |
| --- | ---: | ---: |
| 现有 `app.js`、`index.html`、`style.css` 相对基线 | 13,055 | 3,215 |
| 首次有可靠时间的纳甲，五个 ESM | 322,331 | 90,482 |
| 其中 Tyme 运行入口 | 295,170 | 80,392 |

Cloud Desktop 的 Chrome 已通过独立发布目录打开实际产品，并保留纳甲结果标签页。现场使用手动录入，观察到雷泽归妹之地泽临的四柱、六爻、伏神及可用复制按钮。Cloud 本地入口为 `http://127.0.0.1:3017/`，仅用于 Cloud Desktop。本环境没有托管 HTTP 预览入口。若环境唤醒后监听未恢复，在发布目录重启本地静态服务即可。

| 实际页面截图 | |
| --- | --- |
| [1280px 简易](../../../shared/r4-d/01-simple-1280.png) | [1280px 完整动卦](../../../shared/r4-d/02-moving-1280.png) |
| [320px 完整动卦](../../../shared/r4-d/03-moving-320.png) | [390px 完整动卦](../../../shared/r4-d/04-moving-390.png) |
| [静卦](../../../shared/r4-d/05-static.png) | [多伏神挂载](../../../shared/r4-d/06-hidden-spirits.png) |
| [缺时旧记录](../../../shared/r4-d/07-legacy-no-time.png) | [交节临界](../../../shared/r4-d/08-critical.png) |
| [时间模块失败后的静态盘](../../../shared/r4-d/09-time-failure.png) | |

## 6. 冻结文件 SHA-256

开工记录，结束复核全部一致。

    08eb3063bb25308c2a0a3d1600a02f904a422867d9f745907041e8e685f3598e  najia-static.mjs
    af16e9dc22f2675351a32dec30175c57864931a82d77f59d537591087ecfd48b  najia-time-terms.mjs
    68e97da2d57dc81186931f58c0d41b7399cd3cdad75ce87fa858160928c86a4a  najia-time.mjs
    ae9b2bb043f3b5992fdd65e8ff9878abfbbf8bb158afbeb14bd55294236f9a5f  vendor/tyme4ts/LICENSE
    2846ea952c4a51f4b02aabcd8d371c66e2af57b5ed0a0f6a0f7aba8ad81a43c3  vendor/tyme4ts/index.mjs
    604bfe99f29020bd5465f0511db43863e72b1c169b7c7ac6f55ef23661e99a66  vendor/tyme4ts/package-lock-info.json
    eeac73abf12e7eb136d3863992a8d39eab1f4556a65d67c63e3d15332a8314d8  docs/audits/R4-A-najia-research.md
    590bf7ed6c733ea9175d73bc4151c2f77f7581beb01b4943641cd5ae0ca46644  docs/audits/R4-B-static-engine.md
    3167b866a2ed331291af24e54b539c917fdab2eccb039400a08c61d56654433e  docs/audits/R4-B1-open-source-evaluation.md
    c9df9a72b7061028ca68c77856d963fb37e19ec11fe1d9a3009cb84b5bbdcbc7  docs/audits/R4-B1-static-contract.md
    fcba9ddd471232201e2e1685e07e2f39c9ee0f6b939cf789d0a056d3ce829aa2  docs/audits/R4-B1-static-rule-baseline.md
    11ffb254528e03251cbcb53d1f80ff76c83bc20309ef26ee96e7745016cf8203  docs/audits/R4-C-time-engine.md
    a4ea3377d70b42e2aa1e77b38c1b46e06ea05069eb74f865c0e3edbe55c4779a  tests/fixtures/r4-b1/case-inputs.json
    8b85e084315887b465cc07f76bbf18862b6e0f311183536e3b4fbda9bd25a867  tests/fixtures/r4-b1/change-cases.json
    c556db3e7b58aab3766ff965c0f1e334a69229ab09a42b37b48ce9800b9d7bf3  tests/fixtures/r4-b1/cross-reference.json
    f90d513a31e4776c337c749769b02145491684853dd56f8d8a8820b29225eaee  tests/fixtures/r4-b1/evidence.json
    6eb5084ebf69c4c07b6f47f13861f71b0347536ad4424fd3c7a04519e34fca53  tests/fixtures/r4-b1/source-tables.json
    c964b5ee74d2409451aa3deb0f52b48df90e0eec453673861275c2d55246c3d9  tests/fixtures/r4-b1/static-charts.json
    30f9b26cd76d5c1b51763ecbd7f77efc42ca7dcbb78fdd9df7df488a8209a3e9  tests/fixtures/r4-c/day-reference.json
    ad682ceeb6dcb8c52faaf7da8ac18298a88502995aaaf68077d7b50e5132fa81  tests/fixtures/r4-c/jie-reference.csv

## 7. R4-E 待办

继续核查 R4-B 的八宫全字段、纳干和伏神原典证据，以及 R4-C 的 2053–2100 长期高精度对照。补 Firefox、WebKit、移动真机与屏幕阅读器验收，验证 Cloudflare Pages MIME、缓存和实际资源路径。保持 120 秒临界提醒的现有解释。人工检查所有样式、缺时及重试状态后再定封版结论。

本轮实现双模式结果、版本化新记录、旧记录按当前规则新排、独立纳甲复制、故障降级和发布资源闭包。未增加手动指定时间、真太阳时、自动解卦或历史迁移。没有修改已验收的两计算引擎、冻结夹具或 R5 物理模块。未提交、推送、创建 PR、合并或部署。
