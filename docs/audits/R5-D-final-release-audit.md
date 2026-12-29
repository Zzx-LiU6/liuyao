# R5-D 最终验收与发布准备

## 基线与范围

沿用 R5-C2 工作区版本，Git HEAD 为 `d659071181f973386a0ebd2d49245540eb11f51f`。R5-A 至 R5-C2 的源码、报告和既有未提交修改均保留。R5-D 本轮修改 `README.md`、`ROADMAP.md`，增加生产清单与本报告。生产代码和既有测试断言沿用冻结版本。

用户已确认 R5-C2 视觉。冻结内容为带方孔的模型和黄铜材质、B2 接触求解、B3 共享 3.300 秒播放、C1 落点和位姿继承、C2 3.0 倍目标高度以及币间小幅高度差。桌面和移动币径分别为 76px、60px，舞台分别为 264px、210px。观察 500ms，判爻后展示 700ms。

## 生产依赖及部署

正式产品以 `index.html` 为入口。验证用静态根只包含 [生产清单](../release-files.txt) 的 17 个文件。目录层级沿用仓库，避免维护两套求解或模型源码。

| 用途 | 文件 |
| --- | --- |
| 页面、状态和 CSS 降级 | `index.html`、`style.css`、`app.js` |
| 轨迹及渲染适配 | `coin-landing.js`、`coin-renderer.js` |
| CSS 降级铜钱面 | `images/coin-front.png`、`images/coin-back.png` |
| 网格、材质与贴图 | `prototypes/r5-coin/geometry.js`、`materials.js`、`textures/coin-front.png`、`textures/coin-back.png` |
| Three.js 0.180.0 / MIT | `prototypes/r5-coin/vendor/three.core.min.js`、`three.module.min.js`、`LICENSE` |
| B2 接触求解及轨迹采样 | `prototypes/r5-coin-contact/contact.js`、`throw-motion.js` |
| B3 播放时间轴 | `prototypes/r5-coin-contact-timing/playback.js` |

静态根通过 HTTP 提供相对路径的 HTML、CSS、JavaScript 和 PNG，兼容 Cloudflare Pages 的静态发布方式。发布说明见 [README](../../README.md#cloudflare-pages-静态发布)。AI 工具地址只用于用户主动选择的外部跳转。首页的 Made by LiU 署名仍由原入口提供。实际 Pages 环境未部署。

## Git 与归档边界

建议提交当前冻结版本的 `app.js`、`index.html`、`style.css`、`coin-renderer.js`、`coin-landing.js`，以及 `prototypes/r5-coin/`、`prototypes/r5-coin-contact/`、`prototypes/r5-coin-contact-timing/` 的现有源码、贴图和许可证。提交也应包含 `tests/r5-c-browser.cjs`、`tests/r5-c1-landing.mjs`、`docs/plans/` 下五份 R5 实验报告、R5-C 至 R5-D 验收报告，以及本轮更新的两份产品文档和生产清单。工作分支为 `work`，本轮没有暂存或提交。

生产清单只用于生成静态根。原型页面、实验控制项、测试和报告留在源码仓库。录屏、截图、归档备份、日志、缓存、JPEG 帧、拼接清单和静态根副本留在 Cloud 工作区的 `shared/` 或 `scratch/`，历史实验资料继续保留。

## 已知事项

- 落地反弹较小、落定偏稳，用户已接受。后续可以单独评估小幅增加反弹或摇摆。
- 三维中途降级到 CSS 可能有可见姿态切换，两种动画的抛掷幅度也有差别。
- 当前浏览器测试采用 Chromium SwiftShader 和模拟视口。真实手机、硬件 GPU、其他浏览器及实际移动系统的后台回收仍待实机核查。

## 验证环境与复跑

使用 Node.js 24.22.3、Playwright 1.62.1 和 Chromium 156。矩阵按六轮会话分成桌面和移动两批，先后执行，沿用同一组种子和原有断言。固定种子及故障注入只发生在测试浏览器。录屏和编码排在浏览器回归之后。

```sh
node tests/r1-core-audit.cjs
node tests/r5-c1-landing.mjs
for shard in 0 1; do
  cases=$(python3 -c 'import sys; print(",".join(str(i) for i in range(80) if i//6%2==int(sys.argv[1])))' "$shard")
  R5_C_CASES="$cases" node tests/r5-c-browser.cjs --matrix
done
node tests/r5-c-browser.cjs
node tests/r1-browser-audit.cjs
```

生产清单共 13,753,645 字节。仅包含清单的本地静态根中，17 项文件均通过 HTTP 返回 200，下载字节与工作区文件一致。JavaScript 模块由静态服务器返回 JavaScript MIME。 [静态资源响应记录](/workspace/shared/r5-d/static-http.tsv)

## 已执行的功能与性能检查

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 原有核心逻辑 | 4242/4242 | [核心日志](/workspace/shared/r5-d/core.log) |
| 原有浏览器回归 | 79/79 | [浏览器回归日志](/workspace/shared/r5-d/legacy-browser.log) |
| 集成故障与生命周期 | 13/13 | [集成专项日志](/workspace/shared/r5-d/integration.log) |
| 三维币面矩阵 | 80/80，八种有序组合各十次 | [桌面日志](/workspace/shared/r5-d/matrix-0.jsonl) · [移动日志](/workspace/shared/r5-d/matrix-1.jsonl) |
| 10 组六轮连续投掷 | 60/60，数值检查及浏览器前十个会话 | [轨迹记录](/workspace/shared/r5-d/continuity.jsonl) |

矩阵确认每轮从正式随机接口读取三枚币面，轨迹挑选沿用这一组结果。三维终帧实际呈现的币面与目标一致，最终绘制后进入观察，按顺序记录爻型、展示并解锁。前十个会话逐轮检查下一轮首帧位置和四元数与上一轮终帧一致。最终落点最大偏差为桌面横向 13.29px、纵向 10.08px，移动横向 11.09px、纵向 8.83px，均在 C1 容差内。

80 轮从点击到三维终帧的墙钟耗时 3.317–3.652 秒，中位 3.399 秒。轨迹预计算中位 1.2ms，范围 0.4–14.3ms。桌面 42 轮、移动视口 38 轮，常驻资源计数保持每页 6 张纹理、8 个缓冲。测试中观察及判爻解锁期间没有延续投掷动画帧。软件渲染计时与真机结果需分别解读。

集成故障专项通过 WebGL 不可用、初始化失败、三维纹理失败、轨迹筛选失败、绘制异常、上下文丢失和持续慢帧的七种降级；也验证了投掷、观察及判爻各阶段复位、历史恢复、低动态与手动起卦，以及资源恢复后使用原有抽取结果重试。

## 兼容性补充实测

- 独立静态根在 320px、DPR 2 下首投成功。使用 Chromium 生命周期接口冻结约 800ms 后恢复，投掷中调整视口至 400×760 再回到 320×840，最后准确记录一爻少阳，未切换到 CSS。该用例验证冻结恢复，与真实手机切后台及系统回收分开。
- 320px 下舞台显示尺寸保持 258×210px。DPR 2 时，缓冲区从运动中的 258×210 变为静止时的 387×315，稳定后继续观察 500ms 无新增绘制。调整至 400px 时的缓冲区为 338×210，页面无横向溢出。
- 单独拦截 `coin-renderer.js` 的加载后，CSS 路径用原币面完成同一爻，WebGL 绘制为零。
- 终态资源、视口和 CSS 降级的补充结果保存在 [兼容性日志](/workspace/shared/r5-d/compat.log)。

Cloud Desktop 另做一次实际标签切换。首轮投掷过程中切到另一个标签，再返回产品时只记录了第一爻，第二轮按钮可用。实测后将新的正式产品标签恢复到首页，旧标签保持原状。

## 最终六轮实录

两段从只含生产清单的静态根运行。各自从空历史开始，按同一组目标完成六轮，得到本卦火水未济、变卦山泽损，第 1、4 爻动，各保存一次历史。每次会话观测到 16 个同源 HTTP 请求，许可证随静态文件提供。首次和后续投掷都完成了三维绘制。

| 实录 | 资源就绪 | 点击至三维终帧／轮 | 完整单轮 | 实际绘制频率 | 视频 |
| --- | ---: | ---: | ---: | ---: | --- |
| 1280px · DPR 1 | 2.394 秒 | 3.490–3.615 秒 | 4.691–4.821 秒 | 约 13.6 fps | [桌面六轮](/workspace/shared/r5-d/six-rounds-desktop.mp4) |
| 320px · DPR 2 触摸视口 | 0.986 秒 | 3.354–3.394 秒 | 4.566–4.595 秒 | 约 31.0 fps | [移动视口六轮](/workspace/shared/r5-d/six-rounds-mobile-320.mp4) |

整页录屏单独采集并保留捕获时间戳。编码前核对桌面 399 张源帧均为 1280×920，移动 891 张均为 320×840。成片通过全片解码，并抽查投掷、落定与结果画面。没有发现 C2 对照视频中发生过的局部截图放大、拉伸或界面消失。 [计时和六轮结果](/workspace/shared/r5-d/recordings.jsonl) · [视频尺寸和解码记录](/workspace/shared/r5-d/video-check.log)

## 封版建议

**B，存在非阻塞事项可封版。** 本轮未发现功能正确性、资源路径或稳定性方面的发布阻塞。落地表现和 CSS 切换差异沿用已确认的版本。真实手机及硬件 GPU 仍待实机核查。README 与 ROADMAP 已更新，生产文件校验值与本轮开始时所准备的静态根一致。正式首页已在 Cloud Desktop 打开等待确认。当前没有提交、推送、PR、合并或部署。
