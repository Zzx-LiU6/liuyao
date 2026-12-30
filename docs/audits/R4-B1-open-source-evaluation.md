# R4-B1 补充｜开源纳甲计算库选型审计

**推荐方案 A，自行实现小型纯静态引擎。** 六个候选均能接收既有六爻，并已实际跑完 4096 组输入。Taoracle 和 woniu336 的可比静态字段最贴合冻结契约，但两者都参与过原基线。Taoracle 的完整入口还会引入历法和另有授权说明的卦辞，woniu336 未查到代码再分发许可。Mingyu 的静态函数可作为第二个现代对照。方案 D 可保留为备选，优先评估 Taoracle 的无历法纯函数子集。**R4-B1 仍为 B，64 卦全字段与伏神的独立证据缺口仍须在封版前补齐。**

## 1. 基线与执行方法

分支为 `main`，HEAD、本地 `origin/main` 与通过 GitHub API 只读核对的远端 `main` 均为 `50507e7a1bbdcf5dc82c41551be7cd0a4a49645b`。开工时已有未跟踪的 R4-A、R4-B1 文档与测试材料。复用现有 JSON 及质量检查脚本，校验原文件 SHA-256。试验入口、候选源码和离线构建均在临时目录。工作区仅新增本文。 [R4-A 原稿](R4-A-najia-research.md) · [R4-B1 基线](R4-B1-static-rule-baseline.md) · [冻结契约](R4-B1-static-contract.md)

- 读取固定的 [64 卦夹具](../../tests/fixtures/r4-b1/static-charts.json)、[25 组变卦及静卦夹具](../../tests/fixtures/r4-b1/change-cases.json) 和 [来源规则表](../../tests/fixtures/r4-b1/source-tables.json)。运行原有 `node tests/check-r4-b1-fixtures.cjs`，检查通过。正式产品全量回归未执行。
- 从初爻到上爻枚举 `[6,7,8,9]^6`，冻结送入适配的六爻数组。期望本卦取 7、9 为阳，变卦取 6、7 为阳，仅 6、9 为动。由卦码从固定夹具取本盘和变盘元数据。变卦逐爻以固定六亲矩阵的**本卦宫五行**行查值。另以 6 个有动案例夹具内的 `independentRelation` 核对变卦单独成盘的 36 位六亲。
- 64 组全静输入用于逐卦、逐位和伏神核对。4096 组中有 4032 组产生变卦，对应 24,192 个变盘爻位。25 个固定案例为全矩阵的具名子集，共 19 静、6 动。按位核对伏神时先查候选返回位号，再查支、五行、六亲，有天干时另计干支齐全。候选未提供的字段不从夹具补齐。上下卦和位号的格式转换、由候选自身函数补齐的字段、实际输出缺项分别说明。
- 固定源码用 esbuild 0.25.12 生成浏览器 ESM。Node 24.22.3 与 Chromium 156.0.8078.79 分别执行六组矩阵，统计一致。Chromium 只允许本地 HTTP，记录到 0 个非本地请求。将页面的 `Math.random` 设为一经调用即抛错，各固定输入入口仍完成全部用例。Tianji Python 入口另跑完整矩阵。浏览器测试证明**这些入口及产物**能在当前 Chromium 静态运行，其他浏览器及候选完整应用未纳入验证。
- 原样二进制、简繁转换和短名分开比较。Coaixy、Tianji 使用短名，0 个完整名称逐字一致不代表卦码错。Mingpan 以常见简繁对照转换后有 61/64 同名，剩余为 `渙/涣`、`剝/剥`、`復/复` 三组未纳入基础转换的字形差异。产品名称继续使用现有卦象算法的名称。

### 复核入口

| 候选 | 实际调用方式 |
| --- | --- |
| TaoracleHQ/najia | `src/najia.ts` 的 `cast`。输入 6→4、7→1、8→2、9→3，固定本地民用时 2024-02-10 12:00。用其 `utils.ts` 的 `setShiYao`、`soul`、`gongXing` 与经卦码索引规范化元数据及变卦独立世应。 |
| Coaixy/ichingshifa | `src/core/decode.ts` 的 `decodeGua(s,'甲辰',false,false)` 和 `decodeGua(s,'甲辰',true,false)`，其中 `s` 为六位 6–9 字符串。调用同项目 `getZhiGua` 和 `getMovingYaoPositions`。源码 `decodePan` 同样无条件生成之卦。适配对照另按本卦六显亲过滤原始 `fuShen`，并仅在有动爻时保留变盘。 |
| woniu336/liuyao | `lib/liuyao/najia.ts` 的 `castLiuyao({coins, dayGz:'甲辰', monthBranch:'寅'})`。使用其本变卦 `rank` 和 `generation`，应位与世位相隔三位。直接读取完整 `changedLines`。 |
| Zijian-Ni/tianji | 浏览器脚本 `web/js/liuyao.js` 的 `castFromLines` 和 `analyze`，临时封装仅导出其原有绑定。Python 以 `cast_from_lines` 和 `LiuYaoAnalysis` 另运行，未启动后端或 AI 服务。 |
| ChesterRa/mingpan | `new LiuyaoService().calculate({year:2024,month:2,day:10,hour:12,minute:0,yaoValues})`。使用原始本变卦资料及动位、伏神。另用同仓库 `NajiaCalculator.calculateAll` 与 `LiuqinCalculator.calculate` 显式按本卦宫计算完整变盘支、五行和六亲。 |
| Brhiza/mingyu | `generateLiuyaoChart` 传入既有 `yaos`、手动来源元数据、`2024-02-10T04:00:00Z`、偏移 480 分钟与 `23:00` 口径。用同项目 `eightPalacePlacement` 取变卦独立宫及世应。补齐对照调用 `getNaJiaAndLiuQin` 与 `getHexagramNajiaStems`；主入口的原始 `changedYao` 单列计数。 |

## 2. 候选与许可证

维护快照来自固定版本下载时的 GitHub 元数据。日期为最近推送，星标和发行记录只用于判断项目活跃度，规则正确性以源码及实测为准。许可证检查以仓库正文、第三方声明和实际进入试验产物的运行依赖为重点。未引入的前端框架、MCP/AI 依赖及开发传递依赖未做完整再发布审查。

| 候选、固定提交 | 版本与成熟度 | 复用许可证及条件 |
| --- | --- | --- |
| [TaoracleHQ/najia](https://github.com/TaoracleHQ/najia/tree/108d13a5a2c374376718d2df710c3711275a3c49) · `108d13a5a2c374376718d2df710c3711275a3c49` | `@taoracle/najia@0.1.0` 在 npm 可查；GitHub 无 tag/release。2026-07-27 推送，0 星。库结构最清晰，公开包仍在 0.x。 | 代码 MIT，保留 Taoracle 与 bopo Python 上游版权及许可。固定锁文件 `tyme4ts@1.5.2` 为 MIT。仓库 `NOTICE.md` 单列维基文库卦辞转录及 CC BY-SA 4.0 条款，不能把整包数据视作 MIT。只复用所需纯函数时可排除卦辞文件。 [LICENSE](https://github.com/TaoracleHQ/najia/blob/108d13a5a2c374376718d2df710c3711275a3c49/LICENSE) · [NOTICE](https://github.com/TaoracleHQ/najia/blob/108d13a5a2c374376718d2df710c3711275a3c49/NOTICE.md) |
| [Coaixy/ichingshifa](https://github.com/Coaixy/ichingshifa/tree/849f114e85609f04cf6745d9f3bc3b4357fc12bb) · `849f114e85609f04cf6745d9f3bc3b4357fc12bb` | 源码清单 1.9.0，无 GitHub tag/release，查询 npm 的 1.9.0 返回 404，`latest` 为 1.8.0。2026-08-27 推送，0 星。 | 清单声明 GPL-3.0-or-later，仓库含 GPL v3 正文。静态部署向浏览器发送相关代码时仍需评估 GPL 的源码及分发义务。试验静态入口不含原包声明的 `tyme4ts`，完整历法入口锁定 1.5.0，MIT。 [LICENSE](https://github.com/Coaixy/ichingshifa/blob/849f114e85609f04cf6745d9f3bc3b4357fc12bb/LICENSE) |
| [woniu336/liuyao](https://github.com/woniu336/liuyao/tree/e95ff9d61c552d05c803763f70ec0b7b579e5e65) · `e95ff9d61c552d05c803763f70ec0b7b579e5e65` | 应用清单 0.1.0，GitHub 最新 release v3.3，两种版本体系分开看。2026-11-23 推送，23 星。 | 固定源码未发现根许可证、README 授权声明或 GitHub SPDX，不能据公开源码推定有再分发许可。试验静态文件零运行依赖，独立日期入口使用 `lunar-javascript@1.7.7`（MIT）。生产复用须先得到明确许可。 |
| [Zijian-Ni/tianji](https://github.com/Zijian-Ni/tianji/tree/d0206fd5c0d7e9ce043763df600869d32da9c7f2) · `d0206fd5c0d7e9ce043763df600869d32da9c7f2` | Python 源码 0.4.0，GitHub 最新 release v0.3.0。2026-11-23 推送，20 星。含网页、Python API 和测试。 | 仓库 MIT，浏览器试验脚本无第三方运行依赖。Python 项目声明 Pydantic、FastAPI、Uvicorn，均为 MIT 项目，另有可选 OpenAI 客户端。服务端依赖没有进入静态试验或候选发布链。 [LICENSE](https://github.com/Zijian-Ni/tianji/blob/d0206fd5c0d7e9ce043763df600869d32da9c7f2/LICENSE) |
| [ChesterRa/mingpan](https://github.com/ChesterRa/mingpan/tree/658e0771e028b83c498dc2818995ab591353aef8) · `658e0771e028b83c498dc2818995ab591353aef8` | 清单、GitHub release、npm 皆为 0.1.10。2026-12-28 推送，149 星。多术数 MCP 项目。 | Apache-2.0。再分发须保留许可与适用声明、标注修改，并遵循适用的 NOTICE 条款。服务入口实测只捆绑 `lunar-javascript@1.7.7`（MIT）。主包另有 `@modelcontextprotocol/server@2.0.0`、`iztro@2.6.5`、`zod@4.4.3`，npm 元数据均列 MIT，未进入试验构建。 [LICENSE](https://github.com/ChesterRa/mingpan/blob/658e0771e028b83c498dc2818995ab591353aef8/LICENSE) |
| [Brhiza/mingyu](https://github.com/Brhiza/mingyu/tree/cfbe32eb160552049a150f1701e84c6a8b2332a1) · `cfbe32eb160552049a150f1701e84c6a8b2332a1` | 清单及 GitHub release v2.2.2，根包 `private:true`。2026-12-26 推送，675 星。多系统网站、CLI/MCP 项目。 | 代码 MIT，选取源码需保留许可与版权，单独复核随模块进入产物的数据。全盘试验引入 `tyme4ts@1.5.2` 和 `astronomy-engine@2.1.19`，均为 MIT。静态子集不含它们。根包另有 MCP、React、UI、`caelus` 等依赖，均未纳入静态试验产物。 [LICENSE](https://github.com/Brhiza/mingyu/blob/cfbe32eb160552049a150f1701e84c6a8b2332a1/LICENSE) |

## 3. 实测矩阵

**读表口径**。本盘宫结构为宫位、宫五行、宫内类别及世应同时符合。完整爻位要求有阴阳、干、支、五行、六亲。伏神统计包含位号，只有支的候选另列。变盘码及静盘状态分开显示，避免把静盘重复显示混为动变算法错误。原主入口 `—` 表示字段未提供。

| 候选 | 本盘宫结构 /64 | 本盘逐位 /384 | 本盘伏神 /56 | 有动变卦码 /4032；静盘无变 /64 | 完整变盘与同盘六亲 |
| --- | ---: | --- | --- | --- | --- |
| Taoracle | 64 | 完整 384 | 干支及位 56，64 卦条数全对 | 4032；64 | 完整 4032 盘、24,192 位逐字段吻合。独立变宫与世应用同库纯函数复核均符合。 |
| Coaixy | 64 | 完整 384 | 原始 384 条，其中应取 56、额外 328。按本卦显亲过滤后干支及位 56，64 卦条数全对。 | 4032；0 | 完整 4032 盘、24,192 位逐字段吻合。变盘自身宫与世应符合，宫内类别齐全。 |
| woniu336 | 64 | 完整 384 | 干支及位 56，64 卦条数全对 | 4032；64 | 完整 4032 盘、24,192 位逐字段吻合。独立变宫与世应符合。结果与该夹具存在直接同源关系。 |
| Tianji | —；下卦五行代宫仅 24/64，世应 24/64 | 阴阳 384，五行 128，六亲 94，干支无输出 | — | 4032；64 | 无变盘逐爻纳甲及六亲。Python 与浏览器均复现相同缺口。 |
| Mingpan | 64 | 阴阳、支、五行、六亲各 384；无干 | 支、五行、六亲及位 56，64 卦条数全对；无干 | 4032；64 | 主入口只在动位给变支，12,288 位正确。调用静态计算器后，变盘 24,192 位的支、五行、同盘六亲全对，仍缺天干。独立变宫及世应符合。 |
| Mingyu | 64 | 主入口支、五行、六亲各 384；由本库纳干函数与卦码补齐后完整 384 | 支、五行、六亲及位 56，64 卦条数全对；隐伏返回项无干 | 4032；0 | 主入口仅动位给变爻资料，12,288 位支、五行、同盘六亲正确。用本库静态函数补齐后，24,192 位完整符合，独立宫与世应亦符合。 |

六个候选在全矩阵中的本卦码及动位均为 **4096/4096**。Taoracle、woniu336、Mingpan、Tianji 在 25 个固定样例均符合本卦码、动位及 "无变为 null" 的变卦约定。Coaixy、Mingyu 原始输出在这项为 **6/25**，19 个静卦重复返回自身变盘；按是否有动位抑制重复变盘后，该项为 **25/25**。这一归一同时覆盖全矩阵的 64 个静盘。Mingpan、Mingyu 的原始输出只有 64 个全动变盘在六个位都提供动位资料，不能因此视为完整变盘接口。

六个实际变盘共 36 位。Taoracle、Coaixy、woniu336 的完整同盘六亲为 36/36，Mingpan、Mingyu 原入口动位覆盖为 12/36，调用各自静态函数后同盘六亲均 36/36。把变卦当作另一独立静卦重新输入，各库独立宫基准六亲为 36/36，Tianji 为 13/36。独立成盘六亲仅作核对，不能覆盖同盘值。例为乾四动之小畜，小畜自身巽木，四位未土在原乾金盘是父母，在独立巽盘是妻财。

### 差异与证据等级

- **明确算法冲突**。Tianji 用下卦代表宫五行，并固定按子寅辰午申戌取各位五行。天风姤在其 JS 与 Python 输出中均为世四、应一，下卦巽木被用于算亲。冻结口径为乾宫金、世一、应四；二位辛亥水，其下伏甲寅木妻财。需要重写纳甲和世应的主体才能适配。 [浏览器源码](https://github.com/Zijian-Ni/tianji/blob/d0206fd5c0d7e9ce043763df600869d32da9c7f2/web/js/liuyao.js) · [Python 分析](https://github.com/Zijian-Ni/tianji/blob/d0206fd5c0d7e9ce043763df600869d32da9c7f2/src/tianji/liuyao/analysis.py)
- **流派与输出策略差异**。Coaixy 本宫纯卦六位一律挂伏，另算旁伏，适配时需要丢弃旁伏并筛缺。Taoracle、Mingpan 对每个缺亲取第一个本宫候选，在冻结的八经卦表上仍得全部 56 个位置。未来若规则允许同类多个候选，取首位策略不能替代遍历。Mingyu 的伏位和飞位关系可保留，伏干需另由源纯卦纳干计算。Mingpan 缺天干是规则数据缺项，靠重命名字段无法解决。 [Coaixy 解码源码](https://github.com/Coaixy/ichingshifa/blob/849f114e85609f04cf6745d9f3bc3b4357fc12bb/src/core/decode.ts) · [Mingpan 伏神](https://github.com/ChesterRa/mingpan/blob/658e0771e028b83c498dc2818995ab591353aef8/src/services/liuyao/calculators/FushenCalculator.ts) · [Mingyu 伏神](https://github.com/Brhiza/mingyu/blob/cfbe32eb160552049a150f1701e84c6a8b2332a1/src/systems/liuyao/gua-shen-and-hidden-spirits.ts)
- **既有同源证据**。woniu336 是 REF-W，同一提交直接提供夹具的 64 卦表和经卦内外干支。本次全吻合只能验证执行与转录的一致性。Taoracle 是 REF-T，同一提交曾生成交叉参考快照，未参与展开脚本生成主期望，但已用于选定、核对规则。其 Python 上游与 TypeScript 移植也不能算两份独立证据。 [R4-B1 来源台账](../../tests/fixtures/r4-b1/evidence.json) · [Taoracle 上游对照测试](https://github.com/TaoracleHQ/najia/blob/108d13a5a2c374376718d2df710c3711275a3c49/test/parity.test.ts)
- **本轮新增现代对照**。其余四个候选未见于既有夹具来源台账。Mingpan、Mingyu、Coaixy 增加了现代交叉验证证据，仍可能使用相同传统表或共同现代上游。现有具名卦例为局部转录锚点；没有新增原刊、独立校勘或逐卦古例覆盖。4096 测试增加动变组合覆盖，未增加 4096 份外部来源。 [R4-B1 基线证据评级](R4-B1-static-rule-baseline.md)

### 候选自身验证材料

| 候选 | 已阅读的测试入口及参考边界 |
| --- | --- |
| Taoracle | `test/parity.test.ts`、`test/upstream.test.ts` 与冻结上游快照，主要证明 Python 移植一致性。 |
| Coaixy | `tests/index.test.ts` 覆盖手工输入、变卦与排盘示例。解码规则含数据表和多类附加规则，未取得逐位古籍底本证据。 |
| woniu336 | `tests/liuyao-engine.test.ts` 和 `tests/liuyao-parity.test.ts`，有 Python 参考快照和具名旧例资料。与本项目 R4-B1 夹具的同源部分已单列。 |
| Tianji | `tests/test_liuyao/` 检查卦象与起卦，另有 `tests/test_reference_cases.py`。这些测试的存在没有消除本轮复现的装卦偏差。 |
| Mingpan | `test/liuyao.test.ts` 覆盖六爻服务，另有 `test/authoritative-cases.test.ts` 与时区交叉测试。伏神计算器注释指向《增删卜易》飞伏神章及《卜筮正宗》，未见该静态表的逐项底本定位。 |
| Mingyu | `tests/systems/liuyao-chart.test.ts`、`liuyao-school-depth.test.ts` 等包含排盘、规则和证据回归。规则资源区分《增删卜易》与《卜筮正宗》口径，未验证其 64 卦静态数据的逐项原文出处。 |

表列上游测试用于评估覆盖，未逐仓运行其整套测试。实际通过数量来自本轮统一夹具和浏览器矩阵。

## 4. 静态部署与历法边界

尺寸单位为字节，`esbuild --bundle --platform=browser --format=esm --minify`，gzip 用 `gzip -nc`。数字包含轻量试验包装，表示实际加载的脚本，不等同 npm tarball 或整个网站。

| 候选 | 矩阵入口原始 / gzip | 试验中静态剥离与集成代价 |
| --- | ---: | --- |
| Taoracle | 341,930 / 96,566 | 只导出 `utils.ts` 所需宫、世应、干支、五行和六亲函数为 **3,117 / 1,223**，零第三方运行依赖。再纳入同文件链的 `hidden/transform` 虽移除历法，仍得到 120,635 / 24,960，因模块初始化约带入 114.6 KB 的卦辞。生产若选 D，须限定纯函数子集、保留 MIT 归属，且由项目负责伏神及已有本变卦适配。 |
| Coaixy | 80,733 / 19,581 | `decodeGua` 子图可由构建器剔除历法，仍包含说明及其他排盘规则。需要严格输入、过滤伏神、静卦归一，且需先解决 GPL 分发要求。 |
| woniu336 | 15,618 / 4,678 | 静态入口零第三方，仍要求传日柱和月建才能走公开函数。日期转换另成模块，去掉时相关逻辑需维护派生版本。无明确再分发许可。 |
| Tianji | 9,806 / 3,991 | 无浏览器外部依赖，Python 可独立执行。核心算法缺项使体积优势不足以支持生产复用。 |
| Mingpan | 349,519 / 106,463 | 拆至宫数据和三个静态计算器为 10,672 / 2,707，无第三方运行依赖，仍缺天干。完整包入口主要面向 MCP。 |
| Mingyu | 412,144 / 141,932 | 可仅取静态装卦、宫、伏神函数和卦码索引，为 59,368 / 16,164，无历法及天文依赖。仍带自有卦名资料、额外规则和伏神分析字段，需处理两套卦象数据的边界。 |

各试验 ESM 可从静态服务器按相对路径加载，无运行时 CDN。选中整包时仍需单独验证发布产物、锁定依赖、许可文件和目标浏览器；源码可被 esbuild 打包不等于裸模块引用在 Cloudflare Pages 上可直接使用。

**仅作兼容性调查**。以 2024-02-10 22:00、23:00 与次日 00:00 做小样例。相同民用时的 23:00，Taoracle 默认日柱仍为甲辰、时柱丙子，设 `day-advances` 后为乙巳、丙子。Coaixy、woniu336、Mingpan 的选择也在该点给出乙巳、丙子，Mingyu 显式选 `23:00` 得同值，选 `00:00` 得甲辰、甲子。该样例说明接口口径有差异。Taoracle 的包装将分钟和秒置零并从宿主本地时间读字段；Coaixy 的包装先挪动日期，年、月取日级接口，有交节风险；woniu336 使用本机 `Date`，Mingpan 输入民用时且 `setSect(1)`，Mingyu 支持传固定偏移与换日口径。Tianji 自有历法未纳入这个跨库探针。精确换节、立春、夏令时、支持年份、固定偏移回放与 23:00 跨边界的独立验收仍全部留给 R4-C，继续优先调查固定版本 `tyme4ts` 加项目适配。 [Taoracle 日历包装](https://github.com/TaoracleHQ/najia/blob/108d13a5a2c374376718d2df710c3711275a3c49/src/calendar.ts) · [Coaixy 日历包装](https://github.com/Coaixy/ichingshifa/blob/849f114e85609f04cf6745d9f3bc3b4357fc12bb/src/core/lunar.ts)

## 5. 技术路线与实施门

| 方案 | 正确性证据、成本与项目兼容性 | 结论 |
| --- | --- | --- |
| **A 自行实现** | 按已冻结的八宫序、纳甲表、生克矩阵写纯函数。复用现有基础卦码与名称，静态层零运行依赖，无日期和占断逻辑。初期需实现与审阅规则，长期维护面小。可用多源夹具查错，仍依赖独立底本补证。实际体积待实现后测量。 | **推荐**。规则和接口最容易审计，避免第二套产品卦名表。 |
| **B 直接复用** | Taoracle、woniu336 的核心输出已接近要求，但分涉日期、额外数据或授权。其余候选需要补字段、调整伏神或静盘约定。即使直接接入也需要输入转换、错误契约与名称协调。 | 六个候选均未达到开箱即用的生产条件。 |
| **C 现成库加适配层** | Taoracle 适配成本相对低，但根入口会带历法、卦辞。Mingyu 可拼接完整静态数据，适配层仍须管静卦、伏干、错误契约及项目卦名。Mingpan 需要建立天干规则。Coaixy 的变盘易适配，授权及附加逻辑使收益下降。 | Taoracle 可做临时原型参考，Mingyu 可作固定版本交叉验证。当前无推荐的整库生产依赖。 |
| **D 许可内选取纯函数或规则数据** | Taoracle MIT 的纯静态工具体积小且函数明确，作为备选可减轻世应、认宫、装干支实现工作。选择时需维护上游归属、跟踪固定源码、检查数据版权及同源性；再写项目伏神与基础卦接口。也可研究 Mingyu MIT 静态表，但资料带入面更大。 | **备选**。若决定采用，优先 Taoracle 纯工具子集并排除卦辞。woniu336 仅作研究，Coaixy 仅作规则差异对照，Tianji 仅作基础变卦交叉测试。 |

**R4-B2 建议范围**。在后续授权后实现严格六爻输入与纯 ES 模块，消费既有本变卦码和动位，在独立静态层完成八宫、纳甲、五行、六亲和理论世应。通过 64 卦及 384 位候选夹具，确认无日期、网络、随机源、UI 或存储依赖。产品现有随机源、铜钱动画、历史原始数据及基础卦象语义不因选库改变。

**R4-B3 建议范围**。补齐全位变盘、同盘六亲、伏神及契约失败状态。按 56 伏位、25 样例、4096 组合分别验收；将独立底本锚点、现代实现对照、内部不变量作为三类不同证据。缺口集中在 64 卦全字段、纳干及全量伏神原文证据。本轮未启动引擎或 UI 开发。
