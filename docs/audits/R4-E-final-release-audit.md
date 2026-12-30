# R4-E｜最终封版验收

**最终封版 B。** 用户已接受本次视觉验收、工程验收 B、传统规则证据 B 及下列历法和兼容性限制，R4 开发与验收结束。 传统规则证据仍为 B，新增文本核对补强了八宫、纳支、六亲及具体伏飞挂位，但底本谱系和若干字段仍待校勘。DE440s 已覆盖原先缺证的 2053–2100 年，全范围参考交节均会触发既有临界提示。远期最大差距提示窗仅余约 0.9 秒，未来 UTC 时标也不可预知。120 秒继续只作为提示范围。

**工程验收 B。** 已验证的产品流程和静态发布闭包未发现发布阻塞。Chromium 与 Firefox 已测，WebKit 启动未成功。真机、人工屏幕阅读器与实际部署待验收。**历法证据**新增独立天文模型对照，覆盖完整支持范围，精度结论受历史时标及远期 UTC 模型限制。

## 1. 基线与变更

起始分支为 `main`，HEAD、本地 `origin/main`、通过 GitHub 只读查询的远端 main 都是 `50507e7a1bbdcf5dc82c41551be7cd0a4a49645b`。完成后仍在该提交，暂存区为空。工作区保留先前 R4-A 至 R4-D 的修改和未跟踪成果，以及本轮表列的文件。相对 Git 基线有六个已跟踪文件修改，其中 `app.js`、`index.html` 与发布清单的修改来自 R4-D。冻结计算引擎、时间依赖、参考夹具和 R5 运动链在本轮前后逐项核对 SHA-256。 [R4-D 集成基线](R4-D-integration.md) · [冻结契约](R4-B1-static-contract.md) · [R4-B](R4-B-static-engine.md) · [R4-C](R4-C-time-engine.md)

| 文件 | R4-E 工作 |
| --- | --- |
| [najia-result.mjs](../../najia-result.mjs) · [style.css](../../style.css) | 纳甲显示层语义断行、爻画、字段对齐和标签状态。 |
| [README.md](../../README.md) · [ROADMAP.md](../../ROADMAP.md) | 双模式、固定版本、支持窗口、降级与待验收说明。 |
| [正式发布清单](../release-files.txt) | 核对 R4-D 已纳入的路径与完整闭包，本轮无需新增生产文件。 |
| [新增传统规则及星历验证](../../tests/r4-e-evidence.mjs) · [DE440s 数据生成脚本](../../tests/tools/r4-e-de440s.py) · [独立星历参考](../../tests/fixtures/r4-e/de440s-jie-reference.csv) | 独立复核的可重复测试和仅供验收的数据。 |
| [新增视觉验证](../../tests/r4-e-visual.cjs) · [跨浏览器 WebDriver 验证](../../tests/r4-e-webdriver.mjs) | 对外层几何、窄屏内容、按键焦点、表格语义及复制进行检查。 |
| [本报告](R4-E-final-release-audit.md) | 结论、证据、复现和截图索引。 |

## 2. 视觉验收

「伏神 妻财」与「甲寅木」为两个原子文字单元，可在它们之间换行。六亲与干支五行在本变卦正文也采用同样规则。保留原字号，桌面空间充足时保持一行。纳甲爻画由 34px 调到桌面 46px、窄屏 40px。阴阳总宽相同，阴爻两段各占 40%，中缝占 20%。本变卦对齐，变卦列有细分隔，静卦只显示本卦。外层沿用 720px 最大宽度及原对齐。标签普通选中采用一条细边及底色，悬停提高底色亮度，清晰的 2px 焦点环只用于键盘可见焦点。

## 3. 独立传统规则证据

实际核读一份带页标、自称《增删卜易》古吴版的转录，首页题野鹤老人著、李文辉增删。公开镜像未附可独立认证的刻本影印或出版信息，书内卷号也无法可靠对齐，故下表按可定位章节、转录页和书内印刷页表示。另核读汇编中的《卜筮正宗》装卦纳甲表与安世应诀；该汇编未给出可校勘原刻，与古吴版的独立谱系未知，只作补充 B 证据。维基文库在本环境返回 403。 [古吴版转录，固定提交](https://github.com/gundamdarke398-ship-it/liuyao-divination/blob/6298b7dfd59e40030254469c8dae0483da88879b/references/增删卜易_完整版.md) · [《卜筮正宗》汇编，固定提交](https://github.com/gundamdarke398-ship-it/liuyao-divination/blob/6298b7dfd59e40030254469c8dae0483da88879b/references/卜筮正宗_完整版.md)

| 规则 | 读到的证据及验证边界 |
| --- | --- |
| 八宫、宫内类别、世应 | 古吴版转录 12／印 2 页「附：八宫六十四卦卦名」八宫全序与宫五行一致。转录 24／印 14 页「世应章第六」列乾宫世次及隔两位取应。另以汇编安世应诀补一至五世及游魂四世、归魂三世。64 卦宫、类别和世应字段均核对；印本与各类宫内名称的直接校勘仍欠。 |
| 八经卦内外纳甲与五行 | 「浑天甲子章第四」转录 22–23／印 12–13 页核对八卦 48 位纳支、五行和初至上装卦方向。OCR 的「辰在内」据经卦上下文与另一表「艮」核读。古吴版该表未逐一列干，48 位纳干由汇编表补交叉验证，含乾甲／壬与坤乙／癸。384 个本爻的组合吻合。 |
| 六亲 | 「六亲歌章第五」转录 23–24／印 13–14 页，核对五类宫五行对五类爻五行的 25 格。 |
| 伏神与飞神 | 「飞伏神章第二十八」转录 60–61／印 50–51 页，核对天风姤二爻亥水下伏寅木妻财、天山遁初爻辰土下伏子水子孙，以及山火贲二、三位所列伏神，共 4 处。古例取用神还考虑日月，产品按六显爻展示全部缺亲属冻结口径，不推断 56 位均有原典逐条记录。 |
| 同盘变卦六亲 | 转录 22／印 12 页泽天夬之天风姤，丑戌土按原坤土宫取兄弟；转录 24–25／印 14–15 页「动变章第七」，需之讼按本盘取六亲。核对这两卦及实际动位。旧例只书动位，当前另外展示整组变盘属于已确认界面规则。 |
| 六神、旬空 | 「六神章第十八」转录 37／印 27 页，核对十日干起排，自初至上；「旬空章第二十六」转录 51／印 41 页，六组旬空一致。旧字形「塍蛇」按产品字形归为「腾蛇」。 |

- **A · 有限文本和具名卦例。** 上表可追溯至有页标的转录与具名内容，未核对实体底本。汇编另有诠释把乾宫姤的子孙误写为火，与其宫五行表及古吴版案例不合，未采为证据；无可靠底本支持改变现有规则。
- **B · 规则转录、冻结夹具和现代实现。** 新测试从上述文本另记规则和例子，核 64 卦、384 位、4 个伏位、2 个变盘、10 日干和 6 旬。REF-W 提供冻结底表，REF-T 已用于前期比对，不能把两者一致当作独立原典。
- **C · 工程不变量。** 4096 组合、字段顺序、阴阳动静与内部一致性，见自动回归。规则证据的最终等级仍为 B。

## 4. DE440s 长期历法复核

计算使用公开镜像中的 **JPL DE440s**，固定 Git 提交 `a05f2766c10e46d24467f6fbc59e927f53d4a7d3`，文件 32,726,016 B，Git blob `b7d215c128c2d0331dca17acdddd1db160c334b6`，SHA-256 `c1c7feeab882263fc493a9d5a5b2ddd71b54826cdf65d8d17a76126b260a49f2`。JPL 直连被环境拒绝，镜像文件通过 SPK 解析、天文事件求根及 DE421 重叠比较验证可用，未向官方字节做直接校核。核文件只在测试暂存区。 [镜像固定文件](https://github.com/oklo/solar_system_integration/blob/a05f2766c10e46d24467f6fbc59e927f53d4a7d3/data/de440s.bsp) · [JPL DE440/441](https://ssd.jpl.nasa.gov/doc/de440_de441.html)

Skyfield 1.54 计算地心视太阳的当日真黄道黄经。小寒 285°，其余十一节每次推进 30°。从 R4-C 的 AE 时刻前后各 0.02 TT 日独立确认根存在，二分 22 次。1972 年前以模型 UT1 表示，不套用现代 UTC；其后使用内置闰秒表转换（远期只能假定已知表延续），同时输出模型 UT1 供尺度敏感性比较。AE 初始值只提供搜索区间，不决定根。分位数使用绝对差排序的最近秩，均以秒报告。 [生成方式](../../tests/tools/r4-e-de440s.py) · [参考数据](../../tests/fixtures/r4-e/de440s-jie-reference.csv)

| 比较 | 样本 | 中位绝对差 | P95 | P99 | 最大绝对差 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Tyme 相对 DE440s，1900–2100 | 2412 | 0.858 | 94.520 | 114.834 | 119.102 |
| Tyme 相对 DE440s，2053–2100 | 576 | 62.083 | 113.709 | 117.963 | 119.102 |
| Tyme 相对 DE440s 模型 UT1，2053–2100 | 576 | 49.802 | 88.260 | 90.951 | 91.973 |
| Astronomy Engine 相对 DE440s，1900–2100 | 2412 | 13.575 | 111.812 | 135.671 | 175.308 |
| Astronomy Engine 相对 DE440s，2053–2100 | 576 | 73.331 | 134.673 | 147.137 | 175.308 |
| DE421 相对 DE440s，同尺度重叠 1900–2052 | 1836 | 0.005 | 0.043 | 0.048 | 0.049 |

峰值为 2100 年小暑，DE440s 按现有闰秒表换得 `2100-07-06T23:01:01.102Z`，Tyme 提前 119.102 秒。更早的短区间对照和 AE 模型误差不足以单独代表远期精度。实际运行引擎在 2412 个参考时刻均返回相应临界提示，最大值距提示边缘 0.898 秒。**本轮未发现样本超窗，但不能把窗口当作误差上限。** 封版沿用已验收的时间支持范围、23:00 口径、保存偏移及 120 秒阈值。

## 5. 回归与几何实测

按组统计实际执行结果。重复环境运行、用例和其字段断言没有相加为总数。

| 测试 | 实际结果 |
| --- | --- |
| R1 核心 | 4242/4242。 |
| 既有 Chromium 浏览器回归 | 79/79。 |
| R4-B1 冻结夹具 | 64 卦、384 位、56 伏神、25 组样例检查通过。 |
| R4-B 静态 | Node 与 Chromium 各通过同一 4096 组矩阵及 24,192 个变盘位。 |
| R4-C 时间 | Node 与 Chromium 各通过完整矩阵。2436 个 AE 参照、1836 个 DE421 参照、21,708 个边界和 4824 个参照侧验证通过。Chromium 两个宿主时区及故障注入通过。 |
| R4-D 整套 | Chromium 12/12。含切换无重新随机／写入、历史兼容、时区诊断、缺时、加载失败、快速切换、异步隔离、主复制和降级。 |
| R5 电子真三维币面 | 80/80，使用一个 Chromium 工作器串行。 |
| R5 连续起卦规划及落地 | 10 局各六次，共 60/60。核对落定及连续位姿。 |
| R5 生命周期及故障 | 13/13，覆盖资源及渲染降级、重置、历史恢复、低动态及沿用原随机输入重试。 |
| R4-E 视觉及布局 | Chromium 5 个视口加静卦通过。动盘两伏位，320px 两个伏神均在语义边界换行，375px 起本样例两处均为单行；28 个正文/伏神单元均完整。测量行列标题、本变列可用空间、阴阳爻画、鼠标和键盘焦点。 |

Chromium 156.0.8078.79 同一结果、同一窗口，测量视口左侧为 0。`.container` 与 `#stepResult` 数值相同，两种模式及切回后无横移。

| 视口 | 简易 x / 宽度 | 纳甲 x / 宽度 | 页面横向溢出 |
| ---: | ---: | ---: | ---: |
| 320px | 16 / 283px | 16 / 283px | 0px |
| 375px | 16 / 338px | 16 / 338px | 0px |
| 390px | 16 / 353px | 16 / 353px | 0px |
| 768px | 21.5 / 720px | 21.5 / 720px | 0px |
| 1280px | 277.5 / 720px | 277.5 / 720px | 0px |

Firefox ESR 153.8.0 在同源静态根以五个精确 CSS 视口执行布局、表头语义、伏神与干支单元、键盘焦点及模拟剪贴板验证。修改前复现 768px 下的传统滚动条横移，简易 x=24px，纳甲 x=18px。最终只为结果页保留滚动条位置，两种模式的 x／宽度分别为 320px → 16／276、375px → 16／331、390px → 16／346、768px → 18／720、1280px → 274／720，单位均为 px。键盘切换保留 2px 焦点环。Firefox 的剪贴板使用可控替身，原有实际剪贴板路径由 Chromium 回归覆盖。

Playwright 浏览器下载端点返回 403。Firefox 使用隔离的 Debian ESR 及 GeckoDriver 完成验收。WebKitGTK 2.54.3 备用运行器未能建立会话，故 WebKit 未验证。浏览器视口测试仅反映软件环境，真机、硬件 GPU 与人工辅助技术验收另行记录。

## 6. 发布闭包与材料

在新的独立根 `/workspace/scratch/r4-e-release` 按 [24 项生产路径](../release-files.txt) 复制并逐字节核对清单，总计 14,091,538 B。覆盖既有页面、CSS、脚本、两套币面纹理、Three.js 及许可证、R5 几何／材质／接触／轨迹／播控、R4 四个 ESM 和 Tyme ESM／LICENSE／锁定信息。本次纳甲按需加载的五个模块合计原始 322,640 B，按文件独立 gzip 比较为 90,432 B。由同源静态 HTTP 验证 ESM MIME 与动态导入，简易首次无纳甲及 Tyme 请求。本地发布不需要 CDN、后端、构建器或星历资源。实际 Cloudflare Pages 发布后另验。

Cloud Desktop 已打开并保留本地端口 `3018` 的最终纳甲结果，示例为天山遁之风山渐，含二处伏神。以下截图取自实际产品。对照图使用相同的 320px 样例，修改前来自保留的 R4-D 独立发布根，修改后来自 R4-E 独立发布根。

| 场景 | 实际截图 |
| --- | --- |
| 1280px 简易 | [简易](../../../shared/r4-e/01-simple-1280.png) |
| 1280px 完整动卦 | [桌面动卦](../../../shared/r4-e/02-moving-1280.png) |
| 320px 完整动卦 | [320px 动卦](../../../shared/r4-e/03-moving-320.png) |
| 390px 完整动卦 | [390px 动卦](../../../shared/r4-e/04-moving-390.png) |
| 静卦 | [静卦](../../../shared/r4-e/05-static.png) |
| 多伏神 | [多伏神](../../../shared/r4-e/06-hidden-spirits.png) |
| 缺时旧记录 | [缺时](../../../shared/r4-e/07-legacy-no-time.png) |
| 交节临界 | [立春附近](../../../shared/r4-e/08-critical.png) |
| 时间模块故障 | [静态降级](../../../shared/r4-e/09-time-failure.png) |
| 爻画与伏神语义换行 | [调整前](../../../shared/r4-e/compare-before-lines-320.png) · [调整后](../../../shared/r4-e/compare-after-lines-320.png) |
| 选中和焦点状态 | [调整前](../../../shared/r4-e/compare-before-tabs-320.png) · [调整后鼠标选中](../../../shared/r4-e/compare-after-tabs-mouse-320.png) · [调整后键盘焦点](../../../shared/r4-e/compare-after-tabs-keyboard-320.png) |

## 7. 冻结 SHA-256

开工前记录、封版验收后复算，计算引擎、依赖、旧夹具及 R5 冻结运动链相同。新增独立参考 CSV 不覆盖 R4-C 的既有夹具。

    08eb3063bb25308c2a0a3d1600a02f904a422867d9f745907041e8e685f3598e  najia-static.mjs
    af16e9dc22f2675351a32dec30175c57864931a82d77f59d537591087ecfd48b  najia-time-terms.mjs
    68e97da2d57dc81186931f58c0d41b7399cd3cdad75ce87fa858160928c86a4a  najia-time.mjs
    ae9b2bb043f3b5992fdd65e8ff9878abfbbf8bb158afbeb14bd55294236f9a5f  vendor/tyme4ts/LICENSE
    2846ea952c4a51f4b02aabcd8d371c66e2af57b5ed0a0f6a0f7aba8ad81a43c3  vendor/tyme4ts/index.mjs
    604bfe99f29020bd5465f0511db43863e72b1c169b7c7ac6f55ef23661e99a66  vendor/tyme4ts/package-lock-info.json
    a4ea3377d70b42e2aa1e77b38c1b46e06ea05069eb74f865c0e3edbe55c4779a  tests/fixtures/r4-b1/case-inputs.json
    8b85e084315887b465cc07f76bbf18862b6e0f311183536e3b4fbda9bd25a867  tests/fixtures/r4-b1/change-cases.json
    c556db3e7b58aab3766ff965c0f1e334a69229ab09a42b37b48ce9800b9d7bf3  tests/fixtures/r4-b1/cross-reference.json
    f90d513a31e4776c337c749769b02145491684853dd56f8d8a8820b29225eaee  tests/fixtures/r4-b1/evidence.json
    6eb5084ebf69c4c07b6f47f13861f71b0347536ad4424fd3c7a04519e34fca53  tests/fixtures/r4-b1/source-tables.json
    c964b5ee74d2409451aa3deb0f52b48df90e0eec453673861275c2d55246c3d9  tests/fixtures/r4-b1/static-charts.json
    30f9b26cd76d5c1b51763ecbd7f77efc42ca7dcbb78fdd9df7df488a8209a3e9  tests/fixtures/r4-c/day-reference.json
    ad682ceeb6dcb8c52faaf7da8ac18298a88502995aaaf68077d7b50e5132fa81  tests/fixtures/r4-c/jie-reference.csv
    c6c25aa00778a0072e55fdac0b30f8a47b19a2e846fbbbdcee64d2ab37b10c2f  coin-renderer.js
    bbc40391aceec7637dfefd320ca34e885baf3ab3a19cbb0fd552b240b3362eb5  coin-landing.js
    bfef95971aa0b74b8458c0d7156ad12713cfd389cce77b271c86c2fd58baa7d5  prototypes/r5-coin/geometry.js
    c1d3e9ed60a20b8707afffca18199519ef7f10dd2954d0fb09330c4ce169ed7d  prototypes/r5-coin/materials.js
    7fe92168928f26982d19407ec32b5e000ebf354470f477dd25da3bf56396dc64  prototypes/r5-coin-contact/contact.js
    8c52cc7cf59290a13028e56e84206b73c2b0eff1ec1a6a879dd4fd1677834698  prototypes/r5-coin-contact/throw-motion.js
    70a75ebba8a67d28b642dbc35cc0bacd71db941a19371819aefe2f708c082b86  prototypes/r5-coin-contact-timing/playback.js

## 8. 拟提交范围与发布后验收

建议提交 R4-A 至 R4-E 审计及契约、R4-D/E 正式界面和文档、R4-B/C 计算模块及固定 Tyme ESM/许可证/版本信息、生产清单和 R4 测试夹具及脚本。独立 CSV 可随测试提交，禁止随生产路径发布。截图、录像、完整星历二进制、下载的古籍转录、浏览器及测试运行缓存、发布复制目录均排除。保留 Made by LiU 署名。

发布后人工复核真实手机与硬件 GPU、屏幕阅读器、系统剪贴板权限，以及实际 Cloudflare Pages 的媒体类型、缓存和嵌套导入。继续查校八宫类名称、纳干及完整伏位的印本依据；定期监看远期 UTC 模型与节气临界说明。R4-E 验收时的工作区保留了全部未提交成果，随后由 Final Close 执行正式发布流程。
