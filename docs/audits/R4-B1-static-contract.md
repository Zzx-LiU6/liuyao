# R4-B1｜产品决策与静态引擎接口契约

本文件记录已确认口径，并冻结后续静态引擎的数据交换方式。R4-A 保留研究时的备选方案和出处。代码结构、时间算法及界面留待各阶段。 [R4-A 原始研究](R4-A-najia-research.md) · [本轮证据和验收](R4-B1-static-rule-baseline.md)

## 1. 已确认的产品决策

| 范围 | 冻结内容 |
| --- | --- |
| 静态规则 | 使用 R4-A 第 3 节的京房八宫、纳甲、地支五行、六亲和世应表。每卦六位。本卦和变卦都保留初至上的完整六爻；变盘突出实际动爻。同盘变爻六亲以本卦宫五行为基准。数据保留变卦自身宫、宫五行、类别及理论世应；主表只显示本卦世应。静卦为无变盘。 |
| 伏神 | 仅从本卦六个显爻查缺；日、月、变爻不影响查缺。列出本宫纯卦中所有缺失六亲的伏爻，按同编号附于本卦飞爻。变盘不另挂伏神。 |
| 时间，R4-C | 起卦时间取确认问题时的原始时刻，民用时钟按保存偏移回放。立春换年、精确交节换月、23:00 子初换日，日柱、时柱、旬空、六神使用同一换日口径。完整四柱及月建、日辰、旬空和六神均进入首版。近交节仍以锁定算法排盘并提示临界，不开放手动指定时间和真太阳时。优先验证固定版本 tyme4ts 加适配层，年份范围及精度以 R4-C 的独立证据定案。 |
| 结果与历史，R4-D | 完成起卦后默认简易，提供简易／纳甲视图。共享原始六爻和时间，缺可靠时间仍显示静态盘。保留原始历史字段并新增必要规则版本元数据，按对应版本派生；旧记录首次生成纳甲标「新排」。纳甲提供独立纯文本复制。 |
| 产品边界 | 不新增自动解卦、用神选择或吉凶预测。静态引擎不接日期参数，23:00 与交节配置不属于本静态规则版本。 |

## 2. 函数及输入

后续纯 ES 模块拟导出 `computeStaticNajia(types, deriveBase, options?)`。这是接口签名文档，当前没有该运行模块。

- `types` 为原生、稠密、长度恰为 6 的只读数组，元素精准匹配 `老阳 | 少阳 | 少阴 | 老阴`。索引 0 是初爻，5 是上爻，编号统一为 1–6。数字、英文别名、空格字符串、空槽和超长数组均拒绝。引擎不写入输入，调用基础派生时传独立副本。
- `deriveBase` 为同步纯适配函数，读取六爻并返回 `{ base, changed, movingPositions }`。`base` 和非空 `changed` 为 `{ name, upper, lower }`，卦名来自现有规范算法，`upper/lower` 为单个经卦名，静卦 `changed: null`。适配器使用现有 `getBenGua`、`getBianGua`、`getDongYao`，映射其 `shangGua/xiaGua` 字段。在现有结果接线层将这些函数包入纯闭包，静态模块不直接导入执行 DOM 初始化的 `app.js`。测试可从既有核心审计载入真实纯函数或使用独立夹具适配器。
- `options` 可缺省，支持 `{ profileId?: 'jingfang-najia-static-v1' }`。默认采用该版本。持久化层未来按已保存版本请求，遇未知版本返回可识别错误。测试夹具的 `schemaVersion: 1` 仅描述夹具文件结构，不能当作历法版本或静态规则版本。
- 八宫索引只维护卦码到宫、类别及世应的关系。依据纯卦翻爻掩码或经过复核的索引定位，卦名使用适配器提供的唯一现有名称表。引擎可检查上、下卦、动位和六爻位相容性，拒绝 `未知卦`、异常返回形状或静卦及变盘矛盾。生产模块不会复制夹具中的 64 个卦名。
- 函数确定性同步。数据输入之外不读取日期、DOM、存储、随机源、网络或动画。

## 3. 成功返回与语义

成功为 `{ ok: true, profileId, base, changed, movingPositions }`。返回为新建 JSON 安全数据，不在后续调用中改变。下列表格的中文值是逻辑枚举，显示文案不参与计算。

| 对象／字段 | 类型及约束 |
| --- | --- |
| `profileId` | `jingfang-najia-static-v1`，调用实际采用的版本。版本 ID 对应 [规则及证据台账](R4-B1-static-rule-baseline.md)。日后同名版本的意义不可静默改变。 |
| `movingPositions` | 去重升序整数数组，每个值 1–6，对应输入老爻。无动爻为 `[]`。 |
| `base`、非空 `changed` 共有 | `code` 为六位 `0/1` 字符串，左起为初爻，1 阳 0 阴。另有 `name`、`upper`、`lower`；`palace` 和 `relationBasisPalace` 均用乾、兑、离、震、巽、坎、艮、坤；`palaceElement` 与 `relationBasisElement` 为木、火、土、金、水；`category` 为本宫、一世、二世、三世、四世、五世、游魂、归魂；`shi`、`ying` 是各自卦的独立 1–6 编号；`lines` 恰六项按爻位升序。 |
| `line` | `position` 为 1–6；`yinYang: '阴' | '阳'` 依据所在卦；`stem` 为十天干之一、`branch` 为十二地支之一，须为合法干支配对；`element` 为地支五行；`relation` 为父母、兄弟、子孙、妻财、官鬼之一，依据所在对象的关系基准宫；`marker: '世' | '应' | null` 依据所在卦自己的世应；`moving` 布尔，指该编号是否属于原始实际动爻。 |
| `base` 特有 | 关系基准等于自身宫。 `visibleRelations` 和 `missingRelations` 为不重复列表，按「兄弟、父母、官鬼、妻财、子孙」的固定序排列，两者并集覆盖五类。`hidden` 列表按 `position` 升序，完整记录所有缺亲同位伏神；确定无伏神为 `[]`。无法排盘走明确失败，不使用空列表代替未知。 |
| `base.hidden[]` | `position` 为本宫纯卦伏爻编号；`flyPosition` 为对应的本卦飞爻编号，两者相等；`sourceCode` 为本宫纯卦六位卦码；`stem/branch/element/relation` 为该伏爻自身干支、五行及六亲。显爻由 `base.lines[flyPosition-1]` 查得。 |
| `changed` 的边界 | 静卦明确为 `null`。有动爻时，卦码、经卦、独立宫及世应均按新卦自身求得。六亲计算的 `relationBasisPalace/Element` 明确沿用本卦。全六位按变后的经卦重装，未动位也可换干支。`changed` 没有 `hidden`、`visibleRelations` 或 `missingRelations` 字段。主表只显示 `base` 世应；夹具中的 `independentRelation` 是核对两种六亲口径的附加列，不属于正式输出。 |

## 4. 失败契约

预期输入和适配失败统一为 `{ ok: false, error: { code, position } }`，`position` 为具体 1–6 爻位或 `null`。失败不附带半张盘，不由调用方用默认值继续排盘。

| 代码 | 触发 |
| --- | --- |
| `INVALID_TYPES_LENGTH` | 输入不是原生数组，或长度不等于 6。 |
| `INVALID_YAO_TYPE` | 有空槽或非法枚举，返回首个无效爻位。 |
| `UNSUPPORTED_PROFILE` | 指定了未知静态规则版本。 |
| `INVALID_BASE_DERIVATION` | 适配器缺失、调用抛错、结果形状无效或与输入卦形及动位矛盾。 |
| `RULE_DATA_INCONSISTENT` | 内部规则缺项、索引冲突、合法卦形不能得到完整纳甲。 |

依次检查数组形状、爻值、版本、基础适配器、规则完整性。示例，第四爻为空字符串时返回如下：

```json
{"ok": false, "error": {"code": "INVALID_YAO_TYPE", "position": 4}}
```

## 5. 成功示例｜乾为天四爻动之风天小畜

输入为 `["少阳","少阳","少阳","老阳","少阳","少阳"]`。表面上只有四爻翻阴，但第五、上爻也因外卦改为巽而改装干支。化爻辛未土相对乾金为父母，按小畜单独排盘相对巽木则是妻财。

```json
{
  "ok": true,
  "profileId": "jingfang-najia-static-v1",
  "base": {
    "code": "111111",
    "name": "乾为天",
    "upper": "乾",
    "lower": "乾",
    "palace": "乾",
    "palaceElement": "金",
    "category": "本宫",
    "shi": 6,
    "ying": 3,
    "lines": [
      {"position": 1, "yinYang": "阳", "stem": "甲", "branch": "子", "element": "水", "relation": "子孙", "marker": null, "moving": false},
      {"position": 2, "yinYang": "阳", "stem": "甲", "branch": "寅", "element": "木", "relation": "妻财", "marker": null, "moving": false},
      {"position": 3, "yinYang": "阳", "stem": "甲", "branch": "辰", "element": "土", "relation": "父母", "marker": "应", "moving": false},
      {"position": 4, "yinYang": "阳", "stem": "壬", "branch": "午", "element": "火", "relation": "官鬼", "marker": null, "moving": true},
      {"position": 5, "yinYang": "阳", "stem": "壬", "branch": "申", "element": "金", "relation": "兄弟", "marker": null, "moving": false},
      {"position": 6, "yinYang": "阳", "stem": "壬", "branch": "戌", "element": "土", "relation": "父母", "marker": "世", "moving": false}
    ],
    "visibleRelations": ["兄弟", "父母", "官鬼", "妻财", "子孙"],
    "missingRelations": [],
    "hidden": [],
    "relationBasisPalace": "乾",
    "relationBasisElement": "金"
  },
  "changed": {
    "code": "111011",
    "name": "风天小畜",
    "upper": "巽",
    "lower": "乾",
    "palace": "巽",
    "palaceElement": "木",
    "category": "一世",
    "shi": 1,
    "ying": 4,
    "relationBasisPalace": "乾",
    "relationBasisElement": "金",
    "lines": [
      {"position": 1, "yinYang": "阳", "stem": "甲", "branch": "子", "element": "水", "relation": "子孙", "marker": "世", "moving": false},
      {"position": 2, "yinYang": "阳", "stem": "甲", "branch": "寅", "element": "木", "relation": "妻财", "marker": null, "moving": false},
      {"position": 3, "yinYang": "阳", "stem": "甲", "branch": "辰", "element": "土", "relation": "父母", "marker": null, "moving": false},
      {"position": 4, "yinYang": "阴", "stem": "辛", "branch": "未", "element": "土", "relation": "父母", "marker": "应", "moving": true},
      {"position": 5, "yinYang": "阳", "stem": "辛", "branch": "巳", "element": "火", "relation": "官鬼", "marker": null, "moving": false},
      {"position": 6, "yinYang": "阳", "stem": "辛", "branch": "卯", "element": "木", "relation": "妻财", "marker": null, "moving": false}
    ]
  },
  "movingPositions": [4]
}
```
