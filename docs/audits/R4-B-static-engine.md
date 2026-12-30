# R4-B｜静态纳甲计算引擎验收

**工程实现通过。规则证据维持 B 级。** 按方案 A 实现独立静态引擎。Node 与 Chromium 均通过 4096 组爻型组合，既有核心回归通过 4242 项。两则具名卦例支持部分字段，八宫全表、纳甲干支和全量伏神仍须在 R4-E 补齐独立原典证据。

## 基线与变更范围

分支为 `main`，HEAD、本地 `origin/main` 与 GitHub API 只读核对的远端 `main` 均为 `50507e7a1bbdcf5dc82c41551be7cd0a4a49645b`。开工时已有未跟踪的 R4-A、R4-B1 文档、夹具及工具。原有 12 个文件的 SHA-256 开工与完工一致。已跟踪的文件相对 HEAD 无差异，工作区保留原有未跟踪文件和以下四个新增文件。 [R4-A 研究](R4-A-najia-research.md) · [R4-B1 基线](R4-B1-static-rule-baseline.md) · [选型审计](R4-B1-open-source-evaluation.md)

| 新增文件 | 用途 |
| --- | --- |
| [najia-static.mjs](../../najia-static.mjs) | 纯静态引擎，零运行时导入、零第三方运行依赖。原始 UTF-8 文件 9,353 B，`gzip -nc` 为 3,260 B。 |
| [tests/r4-b-matrix.mjs](../../tests/r4-b-matrix.mjs) | Node 与 Chromium 共享的字段核对、矩阵及边界断言。 |
| [tests/r4-b-static-audit.cjs](../../tests/r4-b-static-audit.cjs) | 读取 R1 oracle 和冻结夹具，接入原有基础函数。可用现有 Playwright 和本地 HTTP 运行 Chromium。 |
| [docs/audits/R4-B-static-engine.md](R4-B-static-engine.md) | 本轮验收与后续接线说明。 |

## 接口与计算

`computeStaticNajia(types, deriveBase, options?)` 同步接收恰好六个原生、稠密的爻型值，按初爻至上爻排列。合法值为 `老阴`、`少阳`、`少阴`、`老阳`。`STATIC_NAJIA_PROFILE_ID` 导出冻结版本 `jingfang-najia-static-v1`。可明确传入 `{profileId}`，未知版本报错。适配器获得输入数组的独立副本。成功返回新建、JSON 安全的 `{ok:true,profileId,base,changed,movingPositions}`，失败返回 `{ok:false,error:{code,position}}`。 [冻结接口及字段定义](R4-B1-static-contract.md)

- **基础算法复用**。以 `getBenGua`、`getBianGua`、`getDongYao` 组成纯闭包，将 `shangGua/xiaGua` 映射为 `upper/lower`。无动爻时适配器给 `changed:null`。模块取用这些函数产生的上下卦、卦名及动位，并核验其与输入阴阳、动位相容。模块按上下经卦生成六位卦码，没有另存卦名表，也不直接加载含 DOM 初始化的 `app.js`。Node 测试通过隔离 VM 读取原始 `app.js`，Chromium 通过实际产品页的经典脚本入口调用同样的函数。 [既有基础算法](../../app.js#L181)
- **八宫与纳甲**。对八个纯卦应用冻结的翻爻掩码，生成不可变宫索引，校验 64 个卦码的覆盖及无碰撞。世位取宫内类别，应位相隔三位。纳干、纳支取实际内外经卦，按地支定五行。六亲函数显式接收基准宫五行，以相生环的距离区分生、克、同类。传统规则依据见 R4-A 第 3 节与确认后的 R4-B1 契约，生产模块独立编写规则，没有读取夹具或复制第三方源码。 [规则表及参考章节](R4-A-najia-research.md#3-静态纳甲规则)
- **本盘、变盘与伏飞**。两盘均保留各自的卦码、卦名、宫、宫五行、类别、理论世应及初至上六位。变盘的 `relationBasisPalace/Element` 沿用本卦宫，静位也按变后的经卦重装，`line.moving` 只标原始动位。独立盘六亲可把变卦另作本盘计算；冻结输出没有夹具所用的 `independentRelation`。本盘按六个显爻查缺，从本宫纯卦逐位取所有匹配伏爻。每条伏神含干支、五行、六亲、纯卦码及 `flyPosition`。对应飞神读 `base.lines[flyPosition - 1]`。无伏为 `[]`，静卦为 `changed:null`，变盘没有伏神字段。

| 错误代码 | 触发及定位 |
| --- | --- |
| `INVALID_TYPES_LENGTH` | 输入非数组，或长度不为六。 |
| `INVALID_YAO_TYPE` | 非法值或空槽，位置为首个非法爻的 1–6 编号。 |
| `UNSUPPORTED_PROFILE` | 版本未知。 |
| `INVALID_BASE_DERIVATION` | 适配器不可调用、抛错、结果异步或形状不符，或卦形、动位、静盘状态与输入矛盾。外部不直接传卦码，非法经卦和与输入不匹配的六位码走此路径。 |
| `RULE_DATA_INCONSISTENT` | 内部宫索引冲突或缺项，或纳甲半卦规则校验失败。 |

只有非法爻值返回具体爻位。其他错误的 `position` 为 `null`，且均不附带半张盘。

## 实际验收

从 R1 核心审计读取独立文王卦序 oracle，以 6/7/8/9 的奇偶与动爻规则独立求本变码。静态字段用冻结的 64 卦夹具，变盘全六位用变卦自身固定字段加独立六亲矩阵的本宫行。另用 25 固定样例核对变化语境下的期望。上述期望未调用被测引擎生成。 [R1 核心审计](../../tests/r1-core-audit.cjs) · [64 卦参考](../../tests/fixtures/r4-b1/static-charts.json) · [25 例参考](../../tests/fixtures/r4-b1/change-cases.json) · [独立六亲矩阵](../../tests/fixtures/r4-b1/source-tables.json)

| 运行 | 实际结果 |
| --- | --- |
| 原夹具质量检查 | 64 卦、384 爻位、56 伏神、25 样例通过。运行原脚本，未运行夹具生成器。 |
| Node v24.22.3 | 4096/4096 组本变码、动位、完整本盘、伏飞位及关系符合。64 静盘返回 `null`，4032 动盘含 24,192 个完整变盘位。64 卦的 384 本盘位、56 伏神及 25 固定样例逐字段通过。25 格五行关系、6 组定向案例、44 个错误输入及适配器断言通过。另用内存副本制造宫索引碰撞，验证内部规则错误返回。 |
| Chromium 156.0.8078.79 | 同样通过 4096 组、24,192 个变盘位、384 个静态本盘位、56 伏神、25 样例、25 五行关系、6 组定向案例及 44 项错误检查。通过本地静态 HTTP 原生 ESM 加载，不经构建。浏览器记录到 0 个非同源请求。 |
| 工程行为 | 每组用冻结原始数组并重复计算，全部输出一致且原输入不变。另验证适配器修改副本、调用方修改返回结果及 JSON 序列化。对 `Math.random`、Web Crypto 随机接口设禁用哨兵，额外对 Node 应用 VM 的随机调用设独立断言，未触发。 |
| 现有核心回归 | 4242 通过，0 失败。UI、历史、复制、随机源、动画及原浏览器入口未改动，本轮未重跑完整 R5 浏览器及动画专项。 |

定向案例覆盖乾甲／壬、坤乙／癸，姤二爻辛亥水下伏甲寅木妻财，遁有两个缺亲及有序伏位，以及姤变乾后妻财出现在变盘却不取消本盘伏神。乾四动之小畜检验异宫、同盘六亲及静位换纳甲。复四动之震检验双盘世应及化爻六亲。固定样例另覆盖八个游魂、八个归魂、多动、全动及无伏神。

    node tests/check-r4-b1-fixtures.cjs
    node tests/r4-b-static-audit.cjs
    R4_CHROMIUM_PATH=/usr/bin/chromium node tests/r4-b-static-audit.cjs --chromium
    node tests/r1-core-audit.cjs

## 现代参考与证据评级

复用开源审计的固定提交及隔离执行入口，用本轮引擎逐盘与实际计算结果对比。源文件及参考依赖留在临时环境。

| 参考 | 比较结果 | 口径和限制 |
| --- | --- | --- |
| [Taoracle 108d13a5](https://github.com/TaoracleHQ/najia/tree/108d13a5a2c374376718d2df710c3711275a3c49) | 4096 本盘宫结构、卦码和动位、64 静盘、4032 变盘宫结构、384 本盘位、24,192 变盘位、56 条伏神均一致。 | 转换四值输入、统一位置编号，用库自身纯函数补上变盘独立宫及世应字段后比较。伏神比较位号、纯卦码及干支五行六亲。该版本已提供 R4-B1 的 REF-T 核对快照。 |
| [Mingyu cfbe32eb](https://github.com/Brhiza/mingyu/tree/cfbe32eb160552049a150f1701e84c6a8b2332a1) | 4096 本盘宫结构、卦码与动位、4032 变盘宫结构、384 本盘位、24,192 变盘位及 56 伏位可比字段一致。64 静盘核对其重复变盘行为。 | 按无动位归一为无变盘。用 Mingyu 自身函数补齐变盘六位、独立宫与世应及干支。同盘六亲传原卦宫。伏神比较位置、支、五行及六亲，其伏神输出缺天干。 |

- **A · 局部具名证据**。乾之小畜的午化未土父母、复之震的丑土兄弟化午火父母及有记载的世应，与具名转录吻合。没有新增影印本或独立校勘，完整字段不据此升为 A 级。 [具名卦例与原典证据台账](../../tests/fixtures/r4-b1/evidence.json)
- **B · 候选夹具及现代比对**。固定夹具中的宫与纳甲规则底表由 woniu336 的 REF-W 提供，Taoracle 的 REF-T 已参与原基线交叉核对。Mingyu 为额外现代对照，其传统或现代上游与其他参考是否同源仍有待查明。全量自动化一致性支持工程验收，无法补齐原典证据。 [开源选型的证据边界](R4-B1-open-source-evaluation.md#3-实测矩阵)
- **C · 内部与工程性质**。八宫覆盖及世应相差三位、变码与全动位对应、显亲查缺及伏飞同位、输入不可变、重复一致、无随机调用、无额外网络及错误契约均通过验证。Firefox、Safari 与移动真机未测试。

## 原有文件 SHA-256

开工时记录，结束时使用 `sha256sum -c` 复核，下列 12 项均通过。

    eeac73abf12e7eb136d3863992a8d39eab1f4556a65d67c63e3d15332a8314d8  docs/audits/R4-A-najia-research.md
    3167b866a2ed331291af24e54b539c917fdab2eccb039400a08c61d56654433e  docs/audits/R4-B1-open-source-evaluation.md
    c9df9a72b7061028ca68c77856d963fb37e19ec11fe1d9a3009cb84b5bbdcbc7  docs/audits/R4-B1-static-contract.md
    fcba9ddd471232201e2e1685e07e2f39c9ee0f6b939cf789d0a056d3ce829aa2  docs/audits/R4-B1-static-rule-baseline.md
    e3fbbf46e46ca21e932e13c83cffb7cf167b9f3c3505b5fb51f28b6f6a9b658b  tests/check-r4-b1-fixtures.cjs
    a4ea3377d70b42e2aa1e77b38c1b46e06ea05069eb74f865c0e3edbe55c4779a  tests/fixtures/r4-b1/case-inputs.json
    8b85e084315887b465cc07f76bbf18862b6e0f311183536e3b4fbda9bd25a867  tests/fixtures/r4-b1/change-cases.json
    c556db3e7b58aab3766ff965c0f1e334a69229ab09a42b37b48ce9800b9d7bf3  tests/fixtures/r4-b1/cross-reference.json
    f90d513a31e4776c337c749769b02145491684853dd56f8d8a8820b29225eaee  tests/fixtures/r4-b1/evidence.json
    6eb5084ebf69c4c07b6f47f13861f71b0347536ad4424fd3c7a04519e34fca53  tests/fixtures/r4-b1/source-tables.json
    c964b5ee74d2409451aa3deb0f52b48df90e0eec453673861275c2d55246c3d9  tests/fixtures/r4-b1/static-charts.json
    c3d5d896bfffff057368434fad3132a7e18346eb73f163457f2c8570f17377d5  tests/tools/expand-r4-b1-fixtures.py

## 后续接口

- **R4-C** 可接收保存的原始起卦时间与独立历法版本，返回时间可用状态及派生的四柱、月建、日辰、旬空、按 1–6 爻位对应的六神。静态引擎不接日期参数，缺时仍可返回完整静态盘。时间规则、历法依赖及精度验证留待 R4-C。
- **R4-D** 在结果边界把 `getBenGua/getBianGua/getDongYao` 包成纯闭包，按保存的版本对原始六爻惰性重算。主表显示本卦世应，变盘用 `moving` 突出实际动位。视图与导出独立处理失败状态，成功后使用同一份计算结果。当前站点还没有加载此模块，接入时再纳入正式静态发布清单。UI、存储、复制和发布操作本轮均未执行。
- **R4-E** 须补八宫全字段、纳甲干支及全量伏神挂位的可靠底本或独立转录证据，并核查现代参考间的来源链。
