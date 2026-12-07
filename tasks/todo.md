# Qink 第一阶段 · 任务清单

> 规格见 `.scratch/qink-phase1/spec.md`，术语见 `CONTEXT.md`，重大决策见 `docs/adr/`。
> 每个里程碑完成后在 [x] 打勾并附验收结果。

## 未关闭事项（2026-12-01 审计整理，全库唯一的前向待办区）

> 下列事项逐条对过代码现状；历史区块（M1 起）全部为已完成记录，**没有**未勾选项。新工作从这里取，完成后勾选并注明日期。执行进展记入 `tasks/progress.md`。

**未做的工程事项**
- [ ] 目标翻篇善后（审查06 P0-1）：周期更替目标清空后只剩引导文字，无「上周期是：X」类呈现（`src/shared/dates.ts` 的 effectiveGoal 返回 null 即空白）
- [ ] 删除无撤销：右键删除即时生效，无撤销无确认（`src/renderer/src/main.ts` deleteTask）
- [ ] 悬浮球单击零反馈与首启引导（审查06 P1-4）
- [ ] 滚入任务老化与出口：滚入判定是纯布尔，无老化机制
- [ ] 材质叙事收尾：ADR-0003/0004/0007 状态行已补（2026-12-01）；历史区块与 .scratch spec 里的「毛玻璃/半透明」措辞读到时顺手校准
- [ ] 单击/双击 260ms 竞态（9/11 旧 P1，`main.ts` EDIT_DELAY_MS）
- [ ] 托盘可发现性引导（Win11 折叠溢出）
- [ ] 第二阶段（MCP）：热重载管道已铺好（ADR-0010）
- [x] **0.5.0 的 git 提交与 GitHub release**（2026-12-07 完成：用户授权后提交推送 main——截止时间二期 + 三个窗口位置修复 `525549f`，连同 12-01 尚未推送的三个提交；GitHub release v0.5.0 已发，Setup + Portable 双包，分发副本在 `E:\下载`）
- [ ] 球贴屏幕边时「展开 → 收起」后球会左移（2026-12-05 装机验收观察到：贴纸贴边被钳、窗口 x 不动是形变连续性的承重墙，代价是球最靠右只能停在距右缘约 90px 处。属设计取舍，未改；要改得同时回答「形变连续性怎么保」）

**待真机验证（装机版实测）**
- [ ] 真实键盘 Win+D 抗性
- [ ] 睡眠唤醒后轻推重绘的窗口可见性
- [ ] 失焦收起的托盘左键抬前/右键撤销两路径
- [ ] 菜单贴边修复的装机版手点
- [ ] 透明边缘鼠标穿透
- [ ] 便携版独立运行
- [ ] 2026-12-01 数据耐久修订的装机态验证：`qink.log` 应出现 `load`（启动数据来源）与 `store-fail`（落盘失败）留痕；Alt+F4 应收成球（`close-collapse` 事件）而非整窗隐藏（2026-12-05 更新：已随 0.5.0 装机；`load` 留痕已在装机日志出现 ✅；`store-fail` 与 Alt+F4 收球仍未在装机态实测）

**待用户主观验收**
- [ ] 拖动手感与紫色调值
- [ ] 设定时间手感（2026-12-05 二期已装机 0.5.0：日期框滚轮改期、打字 `明天 15:30`、日历选日、点小钟表才展开的时刻；到期三幕动效的观感——发丝纹 / 裂开 / 缺块——一并待看。想马上看到发丝纹：给任意一条任务设今天或明天）
- [ ] 形变与投掷手感
- [ ] SimSun 衬线观感（Windows 装机）

**悬案与环境**
- [ ] 文档目录曾被外部整体删除（M4 真实事故），删除者未明
- [ ] dev 的自启注册表条目（`electron.app.Electron`）不会自动清
- [ ] M14-x 测试任务是否已清出 data.json（2026-12-05 核实：**任务区无残留**——20 条全是真实任务；已完成清单里有 10 条 2026-09-11 / 09-14 的疑似测试条目，按字样匹配计数、未读正文，是否清理由用户决定）
- [ ] 历史区块两章重号 M14（`:164` 与 `:179`），改名时顺手处理

**已被现实推翻的旧记载**（读历史区块时勿照做）
- 「dev 与正式版可同时运行」——错，单实例锁互斥（2026-12-01 已在 5 处更正）
- M12 壁纸边界、Win11 自动切玻璃——对象（壁纸采样/glass.ts）已于 2026-10-08 删除
- 「暖纸换肤未合入 main」——已合入（b3d2196）

## M1 脚手架与空壳

- [x] electron-vite 5 + TypeScript 项目结构（main / preload / renderer / shared）
- [x] 依赖安装：electron 38.8.6、electron-vite 5、vite 7.3.6、typescript 7、vitest 5、electron-builder 26、d3-delaunay 6
- [x] 无边框透明窗口创建并显示（永不置顶、不占任务栏）
- [x] git init + 首次提交
- **验收**：✅ 通过——dev 启动正常，截图确认半透明贴纸空壳显示、中文渲染无乱码

## M2 数据与日期引擎

- [x] `src/shared/dates.ts`：本地日期键、季/月/周周期键（ISO 周一起始）、滚入判定、拖延天数、目标过期推导
- [x] `src/main/store.ts`：data.json 读写（文档目录、防抖保存、版本字段）
- [x] vitest 单测：11 例全绿（年末跨季、ISO 周归属 2026-W53、午夜滚入、跨月目标失效、修复年龄）
- **验收**：✅ `npm test` 11/11 通过

## M3 贴纸骨架

- [x] 目标区：引导文字、点击书写/改写（Enter 保存 / Esc 放弃 / 失焦保存）、周期更替自动失效
- [x] 任务区：点击空白输入、回车连续添加、Esc 结束、圆圈完成（淡出占位）、右键改写/删除
- [x] 滚入任务琥珀橙 + 排在上方
- [x] 字号三选（右键抽屉）、字体与配色、季月周字重层级
- [x] 跨午夜 30 秒对表自动重算
- **验收**：✅ 实机三动作走通——写入季目标「发布 Qink 第一版」（实色显示+周期键落盘）；连续添加「写周报」「review PR」（输入框保持待命）；点圆圈完成「写周报」（淡出归档）；data.json 端到端核对正确

## M4 常驻能力

- [x] 托盘图标与「显示贴纸/退出」菜单（代码生成白片琥珀点图标）
- [x] 开机自启开关（Electron 内置 API，右键抽屉，注册表条目已验证）
- [x] 窗口位置记忆（move/moved 双监听 + drag-end 补存；修复了程序化 setPosition 不触发 moved 的真 bug）
- [x] 单实例锁（二次启动即退出并唤回已有窗口，实测）
- [x] 永不置顶、自绘拖动（锚点 + rAF 合帧，不用系统拖动区以保住 M7 手势）
- [x] 关窗 = 隐藏驻留（Alt+F4 实测：窗口隐藏、进程存活）
- [x] 存储加固：启动自愈落盘 + AppData 备份副本（应对文档目录被外部删除的事件）
- **验收**：✅ 全部实测通过。⚠️ 遗留事件：18:51-19:03 间 Documents\Qink 曾被外部删除（原因不明，疑似安全/清理软件），已加双写保险并需用户留意

## M5 毛玻璃层

- [x] 壁纸路径读取（TranscodedWallpaper 优先 + 注册表兜底）、字节经 IPC 传渲染层（绕开跨域画布污染）
- [x] 整图一次性预模糊（实测 192ms / 117KB 贴图），拖动仅平移 background-position（零实时计算）
- [x] 主进程 16ms 节流转发窗口坐标，渲染层 rAF 合批
- [x] 壁纸更换 5 秒轮询检测 + 双层交叉淡入重采样
- [x] Win11 检测自动切官方 acrylic；采样失败/动态壁纸降级纯半透明
- [x] 玻璃采样结果上报主进程日志（可观测）
- **验收**：✅ 采样日志确认；拖动丝滑与质感为主观项，移交用户日常确认

## M6 碎裂与修复

- [x] d3-delaunay Voronoi 切片 + DOM 克隆 clip-path 裁切（像素级保真，无抓图）
- [x] 完成任务 = 碎片从行中心飞散 + 重力下坠 + 旋转淡出（900ms 兜底防隐藏窗口卡死）
- [x] 裂纹 SVG（细胞边界）与愈合淡出，供 M7 复用
- [x] voronoiCells 纯函数单测（覆盖矩形边界 + 随机性）
- **验收**：✅ 13/13 测试通过；观感移交用户

## M7 已完成清单（招牌交互）

- [x] 手势：任务区空白按住右键 300ms + 累计晃动 26px 触发；与快速右键菜单双阈值共存（600ms 手势保护窗）
- [x] 入场：碎片从四散飞回合并成行（逐行 26ms 级联、过冲缓动），行带永久裂纹
- [x] 滚轮逐日往前翻（上滚更早/下滚回向今天，不越过今天），顶部淡字日期，空日提示
- [x] 双击修复：裂纹淡出 → 愈合 → 回今日任务区，琥珀橙由创建日如实推导
- [x] 退出：点别处/Esc，可见行并行碎开；动画期间禁开输入行
- **验收**：✅ 代码路径完整 + 类型/测试全绿；手势手感移交用户实测

## M8 打磨与验收

- [x] spec.md 逐条核对（见 Review）；发现的缺口（副屏拖动）已修复：拖动钳制在主显示器工作区
- [x] 边界场景：跨午夜 30 秒对表（实测逻辑）、开机补算（派生式设计）、周期更替清空（11 例单测）、动态壁纸降级、数据自愈（实测）
- [x] Mimosa 深度安全扫描：0 发现（380 包，静态分析，封印 sha256:f1d5…c707；dev 工具链 npm audit 有 2 条已知通报，不随应用分发）
- **验收**：✅ 客观项全过；主观手感项见 Review 待用户反馈

## M9 打包安装

- [x] 应用图标：代码生成多尺寸 PNG-in-ICO（16–256，白片琥珀点）
- [x] electron-builder：NSIS 安装包（93.6 MB）+ 便携版 + 解包版
- [x] 本机静默安装（%LOCALAPPDATA%\Programs\Qink），正式版运行正常
- [x] 开机自启注册表：`electron.app.Qink` 指向正式版；开发版残留条目已清除
- **验收**：✅ 安装即用；重启自动出现待用户重启确认

---

## Review（2026-09-10 第一阶段交付）

**已完成**：M1–M9 全部里程碑。规格 `.scratch/qink-phase1/spec.md` 全部条款已实现或有对应处理；13 项自动化测试全绿；正式版已安装并运行。

**9/11 运行态证据**：正式版自安装起持续运行并跨过午夜（30 秒对表机制实际触发）；用户已实际使用（添加任务、拖动贴纸）；自启注册表条目正常。滚入琥珀橙的可见效果待今晚午夜后观察（跨午夜时任务列表恰为空）。

**关键修复**：程序化 setPosition 不触发 moved 事件（位置记忆失效）；文档目录数据文件曾遭外部删除 → 启动自愈 + AppData 备份双写。

**待用户确认的主观项**：毛玻璃质感与拖动丝滑感、碎裂/合并动画手感、手势触发手感、重启后自启。可调参数集中在 style.css（色值/透明度）与 shatter.ts/archive.ts（动画时长/碎片数/阈值）。

**遗留**：①数据文件删除原因未明（疑似安全/清理软件），已双写保险，建议留意；②换 Win11 电脑会自动切官方玻璃效果；③便携版已产出但未在本机做独立运行测试。

**第二阶段（MCP）入口**：数据层是纯 JSON 单文件，天然适合 MCP server 读写。

---

## M10 UI 重构（2026-09-11 原型还原）

背景：用户发现正式版"压根没有 UI"——审查定位病根：style.css 自 M3 起从未被引入（Vite 只打包被引用的资源），构建产物无 CSS，历代验收均未拦截。用户随后给出新设计原型（index.html），本次还原到生产并重装。

- [x] style.css 整体重写：Apple 设计 token（只取贴纸消费的子集，名值与原型逐字对齐）；16px 圆角、双层投影 + 内描边、季/月/周 650/550/450 字重层级、渐变发丝分割线、14px 圆圈 hover 态、毛玻璃右键菜单
- [x] 病根修复：main.ts 首行 `import './style.css'` + style.css.d.ts（TS 7 对副作用导入要求声明）
- [x] 碎裂几何换血：Voronoi → 撞击点放射蛛网（glassCells：放射线 + 椭圆化同心环 + 共享顶点缓存）；永久裂纹改层级化发丝裂纹（crackLines：主裂纹变细 + 分支 + 撞击点）；d3-delaunay 依赖移除
- [x] 交互移植：输入行回车原位插入（焦点不再拆卸重建）+ isConnected 失焦守卫；拖动 grabbing 光标
- [x] 玻璃层适配：#note 不用 backdrop-filter（透明窗口滤不到桌面），沿用壁纸采样层/系统 acrylic，仅对齐 token（BLUR_PX 26、saturate 1.5）
- [x] 测试迁移：glassCells 边界/覆盖/随机性 + crackLines 裁剪 + clipSeg（16 项全绿）
- [x] 打包重装：NSIS 出包 → 静默安装 → 运行态截图验收

**Review（9/11）**：typecheck ✅；vitest 16/16 ✅（含面积守恒：实测原型几何固有 <0.5% 角落发丝缝与 ~0.003% 蝶形自交，测试按真实特性卡界）；构建产物含 7.55kB CSS 且 index.html 正确 <link>；asar 内 CSS 在位；正式版截图对比确认毛玻璃卡面/字重层级/琥珀橙全部生效。**分叉声明**：原型 backdrop-filter 路线在生产改为采样层路线（透明窗口技术约束，见 style.css 头注）；原型 token 块裁剪为消费子集。

## M11 原型逐项还原与交互修复（2026-09-11）

- [x] 对照原型与运行界面，确认玻璃合成、阴影裁切、输入和拖动根因。
- [x] 还原 320 × 540 贴纸、雾面覆盖顺序、圆角描边、完整阴影和原型排版。
- [x] 修复中文输入、草稿保存、连续添加、点击编辑、拖动及重复完成。
- [x] 修复已完成清单恢复，增加不打扰主界面的明确入口、日期导航及键盘操作。
- [x] 运行类型检查、单测、构建与隔离数据的界面回归；截图对照原型。
- [x] 打包更新桌面版本，记录验收证据与实际限制。

### 方案与验收

以用户提供的 HTML 为视觉基准，保留真实桌面壁纸和真实任务。仅改颜色无法恢复被裁切的阴影；直接搬原型模拟桌面会遮住真实桌面，因此采用原型尺寸 + 透明阴影留白 + 正确的壁纸/雾面叠层。交互改为局部更新，避免保存一个字段时销毁其他输入和已完成清单。透明留白需鼠标穿透，保证不阻挡桌面。测试使用独立演示数据，禁止把原型种子写入用户数据。


### M11 Review（2026-09-11）

修复玻璃叠层、阴影留白、壁纸原比例与边缘采样；目标与任务编辑采用局部更新，加入输入法组合守卫与草稿保留；完成按钮热区/键盘、双击改写、菜单导航、归档明确入口与日期按钮；拖动改用屏幕坐标，修复位置被后续数据保存覆盖及玻璃末帧同步。

验收：类型检查通过；19项单测通过；24项实际 Electron 构建的界面回归通过，结果见 `.scratch/ui-restore/results.json`。同背景、内容、位置的6组关键元素坐标/字号与原型一致（小于0.1CSS像素浮点误差），贴纸区域RGB平均绝对差0.403/255；截图已查看。安装退出码0，正式版与构建asar哈希一致，目标/任务/已完成记录未变化，正式版运行中的界面控件可读取。

限制：本机桌面截图工具两次返回 Win10 接口不支持（0x80004002），实际桌面截图、物理鼠标拖动和透明边缘穿透未完成实测；不得把隔离渲染截图称作桌面实测。Win11统一壁纸采样的代价、壁纸填充模式假设见ADR-0004。用户正在操作正式版，结束桌面自动输入以免干扰。

## M12 壁纸更换不跟随修复（2026-09-11）

背景：用户报告换壁纸后软件不更新，期望"重启软件就能刷新"。实机取证发现重启也无效——病根是读的就是过期文件：本机 `TranscodedWallpaper` 冻结在 8 月 12 日（Win10 新管线换壁纸改写 `Themes\CachedFiles\CachedImage_*.jpg`，旧文件仍在且可读，被旧逻辑优先命中）；兜底注册表查询值名大小写敏感（本机实为 `WallPaper`）匹配不上；5 秒轮询签名只盯 `TranscodedWallpaper`，永不变故失明。

- [x] 新建 `src/shared/wallpaper.ts` 纯函数：`pickNewestCached`（CachedFiles 挑最新）、`parseRegPath`（整键输出大小写不敏感解析，路径含空格完整捕获，绕开 reg.exe /v 大小写坑）、`buildSignature`（排序稳定的多文件 stat 签名）
- [x] 改造 `src/main/wallpaper.ts`：读取链 = 新旧两条转码管线中 mtime 较新者 → `WallpaperSource` 注册表 → 旧 `Control Panel\Desktop\Wallpaper` → 降级半透明；轮询签名覆盖 TranscodedWallpaper + CachedFiles 全部文件，只 stat 不起子进程
- [x] 新增 `tests/wallpaper.test.ts` 8 项单测（挑最新/前缀不误匹配/含空格路径/签名稳定性）
- [x] 打包重装：NSIS 出包 → 静默安装 → 运行态验收

**Review（9/11）**：typecheck ✅；vitest 27/27 ✅。dev 实机：启动采样 1.68MB（新链生效，不再读 8 月旧图）；SPI 切纯绿测试图 → 5 秒内重采样两次（新旧管线各触发一次，84KB 纯绿体积吻合）→ 切回 img0 → 5 秒内恢复（665KB 吻合）。安装版实测：切绿后 PrintWindow 抓窗玻璃层变绿、切回恢复淡蓝，全程无需重启。临时壁纸已恢复 img0，验证脚本与截图已清场。**已知边界**：reg.exe 输出按本机代码页编码，注册表路径含中文时该来源自动跳过（落到下一来源）；动态壁纸（腾讯壁纸管家实时渲染画面）无文件可采样，本次不碰（桌面截图方案此前两次失败，见 M11 限制）。

## M13 便签高度自适应（2026-09-11）

背景：用户反馈便签高度固定 540，任务少时下方留白太多，应与任务数量关联、空白恰到好处。病根：高度三处写死（shared 常量 540 → 建窗 668 → CSS #note height:540px + .tasks flex:1 撑满），内容对高度零话语权。固定高出自 ADR-0004 原型还原。

- [x] `src/shared/window.ts`：NOTE_HEIGHT=540 改为 NOTE_MIN_HEIGHT=420；新增 windowHeightFor（便签高+上40+下88）、maxNoteHeightFor（工作区上限）、clampNoteHeight；clampNotePosition 改收实际高度参数
- [x] `src/main/index.ts`：建窗以最小高度起步；新增 qink:note-resize 通道（clamp 后 setBounds，左上角锚定，触底上顶位置）；拖动/位置恢复传 currentNoteHeight()
- [x] `src/preload/index.ts` + `env.d.ts`：暴露 resizeNote(height)
- [x] `src/renderer/src/style.css`：#note 改 height:auto + min 420 + max calc(100vh-128px)；.tasks 改 flex:1 1 auto（撑开、触顶压缩内滚）；.goals 去 48% 魔法数改可压缩内滚
- [x] `src/renderer/src/main.ts`：ResizeObserver 盯 #note，rAF 合帧上报高度（值不变跳过）
- [x] tests/window.test.ts 重写（6 项：宽度原型/一比一换算/高度夹取/小工作区兜底/位置 clamp×2）；ADR-0005 记录推翻 ADR-0004 固定高；spec L29 补注
- [x] 验证：vitest 30/30 ✅；typecheck ✅；dev 实测见下

### Review（2026-09-11）

隔离数据端到端验证（.scratch/adaptive-height/verify.cjs，真实 preload 构建 + dev 渲染层 + 内存种子，不碰用户数据）：18 条任务便签 420→746px、窗口 874 精确跟随（±1 DPI 取整）；清空后缩回 420；左上角锚定不动；上报 rAF 合帧去重正常。**首版方案抓到死锁 bug**：只上报可见高度时，CSS 上限 calc(100vh-128px) 以当前窗口为基准、窗口又跟着上报走，18 条任务便签永远卡在 422px——修复为上报"内容需要的高度"（可见高+滚动溢出量）并用 MutationObserver 捕获内容变化，详见 ADR-0005。 vitest 30/30 ✅；typecheck ✅。用户当时正操作桌面，真实桌面交互实测留给用户自验。

## M14 玻璃观感克制：阴影 / 雾量 / 文字（2026-09-11）

背景：用户报告 ① 阴影范围太大；② 便签盖在桌面或其他应用上时玻璃呈"怪异亮青色块"；③ 文字颜色太淡。取证：阴影来自 CSS `--note-shadow`（24px 偏移/56px 模糊/30% 浓度，style.css:15）；玻璃是壁纸预采样假玻璃（ADR-0003/0004），亮青色块源于 `saturate(1.5)` + 白雾固定仅 42%；引导语/提示文字不透明度仅 0.32~0.38。本机 Win10 无稳妥实时玻璃方案（backgroundMaterial 仅 Win11；桌面截图 API 于 M11 两次失败），**用户决定玻璃机制本次不动**，按"中等雾量+自适应"调雾，另修阴影与文字。

- [x] `style.css`：`--note-shadow` 24px/56px/0.3 → 12px/28px/0.2（辅影 1px/4px/0.12）；`--note-mist` 0.42 → 0.55；.plabel 0.55、.goal.ghost 0.6、.composer-hint 0.55、.archive-empty 0.5、.archive-help 0.55；新增 input::placeholder 显式色
- [x] `src/shared/glass.ts`：新增纯函数 `mistAlpha(r,g,b)`——输入模糊贴图平均色，输出 0.55~0.70，越高饱和/越亮/越深雾越重
- [x] `src/renderer/src/glass.ts`：采样模糊完成后 8×8 下采样读平均色 → mistAlpha → 写 `--note-mist`，换壁纸自动重算
- [x] `tests/mist.test.ts`：mistAlpha 边界与典型壁纸色用例
- [x] `docs/adr/0007`：记录决策（替代 ADR-0004 的 42% 雾/大阴影固定参数；机制仍走 ADR-0003。原编 0006，因并行会话的 manual-resize 决策占用了 0006 而改号）
- [x] 验证：vitest + typecheck 全绿；dev 实机核对阴影收敛、亮青壁纸文字清晰；顺带补 M13 真实桌面实测

### Review（2026-09-11）

vitest 35/35 ✅（新增 mist 5 项）；typecheck ✅。dev 实机（Win10 2560×1440）：截图核对——阴影从 24px/56px/30% 收敛到 12px/28px/20% 后光晕明显收紧；用户的亮青色高饱和壁纸上雾量自适应生效（采样平均色命中高饱和档），标题/引导语/占位符全部清晰可读，不再出现"浅字叠亮底"；玻璃机制（采样/模糊/滤镜/平移）未动，符合用户决策。真实键鼠输入验证（顺带覆盖 M13 留下的桌面实测）：composer 点击聚焦、逐条回车建任务、data.json 实时落盘（8 条 M14-1~8 全部保存）、dev 重启后任务完整恢复渲染、内容超过 420px 最小高后便签随长——M13 的"真实桌面交互"补验到此。**遗留**：① 8~10 条"M14-x"测试任务仍在用户便签里（用户当时已回到电脑前，为免干扰自动输入中止，未走右键删除清理），请自行右键→删除；② 打包版要吃到 M14 修复需重新 `npm run package`；③ 本章与下方"边缘拖拽调尺寸"章同为并行会话产物、都标了 M14 号，且曾各跑一个 dev 实例互相顶掉（表现为 dev 无日志退出，已定位为并发重启所致、非产品 bug），建议提交时分两条 commit 并给其中一章改编号。

## M14 边缘拖拽调尺寸 + 双击恢复默认（2026-09-11）

背景：用户要求"鼠标移动到边缘可以调整尺寸，双击恢复默认"。交互语义经确认：拖完就固定（手动高度下任务多了内部滚动，不再自适应），双击边缘恢复默认（320 宽 + 高度自适应）。

- [x] `shared/dates.ts` settings 增 noteW/noteH；`shared/window.ts` 增宽度边界（260–720）、手动高度下限 280 与自适应下限 420 分离、windowWidthFor、clampNoteWidth，clampNotePosition/clampNoteHeight 改收实际宽高
- [x] `main/index.ts` 启动按持久化尺寸建窗（不跳变）；qink:note-resize 升级为 (w,h,winX?)——左边缘拖拽同步平移窗口；高度被工作区截住回传 qink:note-capped；越界检查用实际宽高
- [x] `preload` resizeNote(w,h,x?) + onNoteCapped；env.d.ts 同步
- [x] `index.html` 五个边缘热区（左右/底 + 两下角）；`style.css` 细条热区与方向光标
- [x] `renderer/main.ts` 尺寸状态（curW/manualH 两档）、边缘手势（rAF 合帧、setPointerCapture 兜底 window 监听）、双击重置、上报分模式（自适应报期望高度 / 手动报固定值）、win-pos 跟踪
- [x] 回归：typecheck ✅；vitest 36/36 ✅（新增宽度边界/双模式高度下限/新 clamp 签名）
- [x] `.scratch/adaptive-height/verify.cjs` 六阶段 18 项全通过：持久化尺寸启动应用 → 底边拖高跟随+落盘 → 右边缘拖宽 x 锚定 → 左边缘拖宽窗口平移跟手 → 双击恢复默认+清持久化 → 清空缩回 420

### Review（2026-09-11）

验证脚本自身两处缺口曾造成误报：宿主未推 win-pos（渲染层左边缘锚点拿到 0）、未隔离 userData（把 dev 实例挤掉），修复后全绿——生产代码无改动。用户桌面上的 dev 实例因 electron-vite 父进程退出被遗弃过两次，已清理并用脱离会话的方式重启，玻璃采样正常。打包正式版需重新 `npm run package`。

### M14.1 修复：长按/拖动便签自动跳到屏幕顶（2026-09-11）

用户报告"左键长按标签时标签会自动向上移动"。真实鼠标 + 主进程日志抓到根因：**Windows 会给透明窗口的 HWND 自动外扩**（本机外扩到 ~1300×1400 物理像素，且每移动一次 ±1px 跳动），M13 起 `currentNoteSize()` 改从 `win.getBounds()` 推导便签尺寸，读到的是外扩后的假尺寸——拖动越界检查以为"便签比屏幕还高"，直接把 y 钳到 workArea 顶（日志证据：`wh=1256x1272 -> 19,0`，且每帧 +1 上涨）。

- [x] 修复：主进程维护权威尺寸 `noteSize`（启动按持久化值记账，仅在 note-resize 处理器里更新），拖动/恢复位置一律用它，**不再读窗口矩形**；getBounds 在透明窗口上宽度、高度、原点全部不可信
- [x] 实测验证：修复前长按微动即跳顶；修复后真实鼠标拖拽 2000+ 帧跟随，`wh=320x420` 全程稳定、无一次钳顶
- [x] 清理诊断日志；typecheck ✅；vitest 36/36 ✅

## 单击恢复已完成任务 + 移除「返回」按钮（2026-09-11）

用户两点要求：① 已完成清单里的碎裂任务条**单击**就能修复回到待完成（原为双击）；② 删掉清单右上角的「返回」按钮。恢复逻辑本体（裂纹淡出 → onRestore 移回 tasks → persist）M7 就有，只换触发方式。

- [x] `renderer/archive.ts`：档案行 `dblclick` → `click`；aria-label/title 文案「双击或按回车恢复到今日」→「单击或按回车恢复到今日」；头部注释同步；键盘恢复（回车/空格）与防重入保留
- [x] `renderer/archive.ts`：删 `const back = button('返回', …)` 及 toolbar.append 里的 back；退出路径剩 Esc / 点清单外 / Ctrl+Shift+H，不受影响
- [x] `renderer/style.css`：清理 `.archive-back` 死选择器（实际 class 一直是 `archive-nav`）
- [x] `.scratch/qink-phase1/spec.md`「修复」条目：双击 → 单击，注明变更缘由
- [x] 回归：typecheck ✅；vitest 36/36 ✅

### Review（2026-09-11）

在用户正在运行的 dev 实例上实测（渲染层 HMR 自动吃到改动）：打开清单 → 无障碍树确认工具栏只剩「前一天/日期/后一天」且文案已是「单击或按回车恢复到今日」→ 单击「测试」→ 该行从清单消失 → Esc 关闭 →「测试」回到待完成区并按滚入规则置顶。取舍说明：单击比双击易误触，但恢复代价低（点圆圈即可再完成），用户明确要求，照做。注意：验证把用户档案里的「测试」真实恢复到了待完成区，属预期数据变更。

## 安装最新正式版（2026-09-11 15:0x）

用户要求把最新改动装进正式版。`ELECTRON_BUILDER_BINARIES_MIRROR=… npm run package` 产出 `dist/Qink-Setup-0.1.0.exe`（14:53），静默安装（`/S`）覆盖 `%LOCALAPPDATA%\Programs\Qink`。

- [x] 打包前校验：新 bundle 含「单击或按回车恢复到今日」、无「返回今日任务」
- [x] 安装：第一次 `/S` 卡住 8 分钟（安全软件扫描新落地安装包的既往模式），强制终止重试后 30 秒装完；安装器会自动关掉正在运行的旧正式版
- [x] 装后校验：Qink.exe 与 app.asar 时间戳 14:53；asar 内 index.html 只引用新 chunk（`index-CEDXrRt-.js`，含新文案）；out/renderer/assets 里几个历史死 chunk（含旧文案）被一并打进 asar，无引用、不影响运行，属 `out/` 从不清理的历史现状
- [x] 启动正式版运行核对：贴纸正常显示，待完成区与 data.json 完全一致（M14-1,2,5,6,7,8；归档 M14-3,M14-4,测试）——用户 15:03 已在新版上亲手单击恢复过 M14-8，功能端到端可用
- [x] 自启注册表清理：`electron.app.Electron`（指向 node_modules 开发版，M13/M14 开发期间复发）已删，保留 `electron.app.Qink` → 正式版；每次启动 app 会按 settings.autostart 刷新自己的条目，dev 条目 Electron 不会自动清

### 教训补充

- dev（app name `qink`）与正式版（`Qink`）的 userData 路径字符串不同 → 单实例锁互不感知，可同时运行；而数据都写 `文档\Qink\data.json`，后写者覆盖先写者。开发期验证数据时**必须先确认只有一个实例在跑**。（2026-12-01 更正：前提错误——打包产物 package.json 的 name 均为 `qink`，Windows 路径不分大小写，两版 userData **相同**、单实例锁**互斥**、不能同时运行；正确说法见 AGENTS.md 与 lessons.md 同日更正版。）
- 在 2560×1440 全屏截图上直接读小字号文本（如任务行）极易看错（本次把 M14-5/8 误读成 M14-3/4，凭空排查了一场"数据回滚"），凡要引用屏上文字，先 zoom 再读。


## 任务标记置顶（双击紫色）+ 拖动排序（2026-09-11）

用户两点要求：① 任务可双击标记——被标记后变紫色并自动置顶，再双击取消；② 任务可上下拖动调整顺序。经确认的交互分配：双击从「改写」让位给「标记」，改写迁移到单击（260ms 延迟判定，同 Windows 桌面图标手法）；任务行专用于拖动排序，wireDrag 排除 .task（拖窗口改在目标区/输入区/空白处按住）。

- [x] `shared/dates.ts`：Task 增 `pinned?: boolean`（旧数据无字段 = 未标记，浅合并天然兼容，version 不动）
- [x] 新建 `shared/tasks.ts` 纯函数：`composeTaskOrder`（三层分区：标记 > 滚入 > 今日，区内稳定）+ `applyReorder`（拖动落点钳制同分区，返回数组序 = 显示序）；`tests/tasks.test.ts` 9 例
- [x] `renderer/main.ts`：orderedTasks 改调 composeTaskOrder；taskRow 加 .pinned 类；单击延迟改写 + 双击 togglePin（FLIP 跳位动画）；右键菜单首项「标记置顶/取消标记」；wireTaskDrag 行拖动手势（4px 启动、让位平移、落点钳制、松手 applyReorder + persist + FLIP、cancel/blur 复位）；renderTasks 拖动中跳过；suppressClick 防松手误触
- [x] `renderer/style.css`：--violet/--violet-ink 变量；.task.pinned 圆圈紫边 + 文字紫墨（照 .rolled 模式，写在其后使叠加时紫覆盖琥珀橙）；.task.drag-sorting 浮起带影；.text 加 user-select:none
- [x] spec.md 补注：任务区「排序 / 删除改写 / 滚入分区」三条 + 非目标列表移出拖拽排序与置顶
- [x] 验证：typecheck ✅；vitest 34/34 ✅（新增 9）；隔离端到端 13/13 ✅

### Review（2026-09-11）

纯逻辑：三分区排序、跨区钳制、数组序=显示序不变量各有单测。端到端（`.scratch/task-pin-sort/verify.cjs`，构建产物 + 内存种子 + 合成指针/点击事件，不碰用户数据）：初始分区、双击置顶（含 computed 紫色 rgb(124,58,237)/rgb(91,33,182) 断言）与取消回位、拖动交换与落盘、拖到顶被钳制在今日区、拖动中途 drag-sorting 类 + 阴影 + 让位行、松手无残留、单击 450ms 后出现改写框、双击不误进编辑——13/13 全过，明细见 results.json。

取舍：① 单击改写有 ~260ms 延迟感（单击/双击并存的固有代价，换来改写直达）；② 任务行不能再拖窗口（拖窗口区域缩小到目标区/输入区/空白）；③ 标记与滚入叠加时紫覆盖琥珀橙（主动行为优先，碎裂克隆自动带色）；④ data.tasks 数组序从「创建序」变为「显示序」，所有排序都经 composeTaskOrder 分区，对任何输入稳定。待用户实测：真实鼠标双击/拖动手感、紫色调值（--violet/--violet-ink 可调）。注意：改了 shared/dates.ts，dev 需完全重启才能吃到（主进程也引用它）；打包正式版需重新 `npm run package`。

### 拖动动效打磨（2026-09-11 用户反馈"过于生硬"）

生硬的三个来源与对应修复：① 浮起效果（阴影/底色）因 `transition: none` 瞬间出现/消失 → drag-sorting 改为只让 transform 不过渡（跟手），阴影/底色/透明度走 150ms 淡入淡出，.task 基础过渡补 box-shadow/background-color 供撤类后渐隐；② 松手立即重建导致浮起视觉瞬变 → 改两段式落位：先撤 drag-sorting 让被拖行带着内联位移滑向最终槽位（preview 槽与原槽中心差）+ 浮起渐隐，300ms 后动画演完再 renderTasks 净化（data 已新序，重建无跳变）；③ 让位行 0.36s ease 追赶感强 → 拖动期间 .tasks.sorting 作用域内让位/落位行专用 `transform 0.26s cubic-bezier(0.2, 0, 0, 1)`（Material standard 缓出）。取消路径（pointercancel/blur）同步优化：滑回原位 + 浮起渐隐。连续拖动冲突：begin 时若上次落位未收尾（landingTimer）先净化再快照。

- [x] style.css：.task 补 box-shadow/background-color 过渡；.drag-sorting 改淡入淡出式；新增 .tasks.sorting .task:not(.drag-sorting) 专用曲线
- [x] main.ts：landingTimer 两段式落位；begin 冲突净化；取消路径渐隐
- [x] 验证：typecheck ✅；vitest 34/34 ✅；端到端 14/14 ✅（新增断言：松手 80ms 时浮起类已撤、被拖行带 translateY 滑向槽位，450ms 后重建净化无残留）

## 项目全面审查（2026-09-11）

用户要求：对整个项目做使用体验、性能等方面的彻底审查，结果放 `docs/` 下新建的审查文件夹。产出 `docs/review/`（6 个文件）：

- [x] README.md：总览 + 分级问题总表（P1×4 / P2×6 / P3×4）+ 处理顺序建议 + 验证证据
- [x] 01-ux.md：使用体验（亮点 8 项；P1：删除无撤销、单击/双击 260–500ms 竞态死区、Win11 托盘折叠可发现性）
- [x] 02-performance.md：性能（实测 4 进程约 325MB、零运行时依赖；峰值动画元素与 IPC 路径逐条推演）
- [x] 03-code-quality.md：代码质量（分层正确、注释质量高；main.ts 1088 行六套状态机待拆）
- [x] 04-data-safety.md：数据安全（CSP/隔离配置过堂；P1：落盘非原子建议临时文件+rename；P2：setData 无 schema 校验）
- [x] 05-testing-engineering.md：测试与工程化（34 测全过的用例质量抽查；渲染层零覆盖是最大风险面，给出两步走建议）
- **验证**：审查期间 `npm test` 34/34 ✅、`npm run typecheck` 零错误 ✅；已安装版 Qink 正在运行（4 进程实测内存），依教训未启 dev 实例避免 data.json 双写覆盖

## 应用 Logo 全量替换(2026-09-27)

背景:用户提供品牌 logo(`qink.jpg`,黑底白 Q 折纸风),要求替换此前"白圆片+琥珀橙圆点"程序化占位图标。经确认的两个取舍:应用图标用**黑底圆角**(约 20% 圆角,近 Win11 观感);悬浮球(收起形态)也换成真 Q。关键约束:球面是浅色磨砂玻璃(`--note-surface`),Q 必须用墨色而非白色,否则不可见。

- [x] 源图入库 `build/logo/qink.jpg`(72KB,单一事实源)
- [x] 新建 `scripts/export-logo.ps1`(Windows 自带 GDI+,零 npm 依赖):中心方裁 → 全分辨率烘焙 20% 圆角(TextureBrush+FillPath 抗锯齿)→ HighQualityBicubic 缩放出 `tile-{16..256}.png` + `tray-32.png`;另产 `glyph-256.png`——亮度映射为 alpha(黑=透明/白=不透明,低亮度阈值 20 防 JPEG 噪点灰雾),色面烘墨色 `#1d1d1f`(与 `--fg` 一致)
- [x] `scripts/gen-icons.mjs` 改为读 tile-*.png 打包 `build/icon.ico`(ICO 容器代码复用);`scripts/gen-tray.mjs` 改为读 tray-32/glyph-256 产出 `src/main/tray-icon.ts` + 新增 `src/renderer/src/logo.ts`(均内联 data URL,沿用既有免路径方案)
- [x] `src/main/index.ts`:BrowserWindow 补 `icon`(dev=项目根、打包后读 asar 内 build/icon.ico;平时 skipTaskbar 不可见,Alt+Tab/系统对话框兜底)
- [x] 悬浮球:`index.html` #fab 内联 SVG(圆+柄放大镜)→ `<i class="logo">`;`style.css` `#fab .logo` 用 CSS `mask-image` + `background: var(--fg)`(Q 跟随墨色变量,几何 24px/透明度 0.9);`main.ts` 注入 mask 图
- [x] electron-builder.yml 零改动(`win.icon: build/icon.ico` 原配置直接生效)

### Review(2026-09-27)

**验证全过**:① 中间资产目检——tile-256 圆角干净、tray-32 的 Q 可辨、glyph-256 alpha 直方图正确(背景 5 万像素 A≈0 / Q 体 1.2 万像素 A>224),白底合成无灰雾;② `npm run typecheck` ✅、`npm test` 34/34 ✅;③ 打包 `npm run package`(带镜像变量)成功,从 dist/win-unpacked/Qink.exe 提取关联图标确认为 Q 圆角黑片;④ dev 运行态截图(真实桌面 2560×1440):托盘区清晰显示黑底白 Q 圆角片,悬浮球显示浅色磨砂球+墨色 Q,与设计一致。

**验证期现场管理**:已安装版正在运行,按单实例约束先 taskkill 再起 dev,验证完已恢复安装版运行(4 进程),data.json 未扰动(noteMode=ball 保持)。~~桌面上的安装版仍是旧图标~~ → **已收口(同日 M15 重装后)**:14:16 新包装上后桌面 lnk 仍显示旧图,根因是旧安装器遗留 lnk(指向小写 qink 路径)+ Windows 图标缓存——重建桌面/开始菜单 lnk + `ie4uinit -show` 刷缓存后,截屏确认显示新 Q 圆角黑片(详见 lessons.md 同日条目)。`dist/Qink-Setup-0.1.0.exe` 已产出(本验证用,未安装),静默安装 `/S` 即可(M9 先例:安装器会自动关旧版)。

**管线说明**:以后换 logo 只需 ① 覆盖 `build/logo/qink.jpg` → ② `powershell -File scripts/export-logo.ps1` → ③ `node scripts/gen-icons.mjs && node scripts/gen-tray.mjs` → ④ 重新打包。tray-32.png 独立于 tile-32 存在,专为"16px 渲染下 Q 不清"预留微调位。

## M15 任务截止时间（2026-09-27 交付）

规格见 `.scratch/task-due-time/spec.md`（grilling 共识，用户逐题确认）。核心：可选 `dueAt`（今天=时刻 / 明起=日期）；最后 24h 自动置顶变红；逾期后悬浮球裂缝常亮；完成/改期/删除解除。无通知无弹窗——提醒靠看见。分区四层（紧急>标记>滚入>今日），色阶 红>紫>橙>常规，状态派生不落盘。

- [x] `shared/dates.ts`：Task/ArchivedTask 增 `dueAt?`
- [x] 新建 `shared/due.ts`：`dueStatus` 判定表（日期任务 D-1→明天/D→紧急/D+1→逾期；时刻任务 now<T 紧急/≥T 逾期）+ `parseDueInput` 窄语法解析（`15` `15:30` `9/30` `明天` `后天`；拒绝已过时刻/`0:00`/乱码/越界；未来最近匹配顺延一年；非闰 `2/29` 拒绝）+ `dueHint` 淡字
- [x] `shared/tasks.ts`：composeTaskOrder 四分区 + zoneOf 共用 helper + applyReorder 钳制同步
- [x] 渲染层：右键「设定时间」（预填绝对格式、清空=取消、乱码抖动 input-shake、IME 守卫）；`.task.urgent` 红（--danger，叠加时红>紫）；`.due-hint` 行尾淡字；悬浮球 `.crack` SVG 裂纹（仅逾期、常亮）；拖拽分区边界四层；修复任务原样带回 dueAt；30 秒对表幂等核对裂缝
- [x] 测试：tests/due.test.ts 14 例 + tasks.test.ts 增 4 例
- [x] 端到端 `.scratch/task-due-time/verify.cjs` 14/14 + 打包重装

### M15 Review（2026-09-27）

**验证**：typecheck ✅；vitest 52/52 ✅（含既有 34 项回归全绿）；端到端 14/14 ✅（构建产物+内存种子：四分区初始序、淡字、红无文字、裂缝亮、乱码抖动、设「明天」落盘 2026-09-28T00:00:00、出生即红（23:59）、清空取消回区、完成逾期入档带 dueAt 且裂缝灭、改期）。归档展开 `{...t}` 天然携带 dueAt。

**开发中修掉的自设 bug**：解析器 `2/29` 年顺延顺序错误（今年非闰时构造即滚动，闰年也设不上）→ 重排为「先试今年、已过再试明年、两年都无效才拒绝」；端到端断言两处错（f2 取消后数组序期望没算上「进过紧急区已前移」；日期算术把 9-28/9-29 写反）——实现正确、断言错，均已修正。

**打包与安装（两次环境坑）**：① Electron 本体下载走 GitHub 超时——`ELECTRON_BUILDER_BINARIES_MIRROR` 只管 builder 自身二进制，**还需 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`**（已补进 AGENTS.md）；② 旧 `dist/win-unpacked` 被占 EPERM → 删目录重跑。安装 `/S` 再现既往模式：第一次挂着（旧版进程未退，安装器等待），强杀安装器+旧版后重试 30 秒装完，退出码 0。装前 asar 字节级校验含「设定时间」/「crack」。

**运行态**：正式版（14:16 构建）4 进程运行中；用户数据完好（8 任务 / 40 归档 / version 1），无 dueAt 旧数据零异常。真实键鼠手感（右键设定时间、抖动反馈、红色观感、球裂缝——需真出现逾期任务才可见）待用户实测。

**已知取舍（spec 已录）**：多条逾期全红+裂缝常亮可能脱敏（红是真话）；今天时刻任务出生即压过手动标记（规则零特例）；pinned+紧急时紫色被红盖（pinned 字段无损）。

## M16 空闲自动收起（2026-09-27）

用户要求：进入工作状态后不到完成任务不会看贴纸，展开态不该一直占桌面——若干分钟无操作自动收回悬浮球。定 10 分钟（收起可逆、双击即回，偏短更快回归干净桌面）。

- [x] `renderer/main.ts`：`IDLE_COLLAPSE_MS=10min` + `lastNoteActivity`（note 上 capture 监听 pointerdown/keydown/wheel 续命，鼠标路过不算）；`noteIdleExpired()`（拖动中/输入聚焦/清单打开时不收）；挂进 30s 对表 interval（间隔 min(30s, 超时/2)）；`setForm` 切换即重置计时（防刚展开被下一 tick 收走）
- [x] spec.md「常驻行为」补注
- [x] 实测：常量临时 3s，`.scratch/task-due-time/idle-check.cjs` 真实等待断言 6/6（超时收球、双击展开、交互续命、窗口重算）
- [x] typecheck ✅ · vitest 52/52 ✅ · 打包重装 + 更新分发副本

## 阴影体系收敛（2026-09-27）

用户反馈阴影「太突兀、太多了」。取证（ADR-0008）：M10+ 蛋白石琉璃把深度全押在分层阴影上，主阴影回弹到 24/56/30% 深海军蓝，五个带影表面（便签/球/菜单/胶囊/拖动行）各自为政——M14 收敛过一次又散掉，说明缺的是体系不是数值。

- [x] `style.css`：`:root` 建立四档阴影 token——`--shadow-float`（便签/球，10/28/.16+2/6/.08）、`--shadow-raised`（hover/拖起）、`--shadow-overlay`（菜单/胶囊）、`--shadow-inline`（拖动行）；色相统一墨色 `rgba(29,29,31,…)`；全部硬编码阴影替换完毕，`--note-shadow` 删除
- [x] 层削减：悬浮球三层投影→两层；hover/拖起共用 raised 档，抬起感由 scale(1.07) 承担
- [x] 视觉验证：`.scratch/shadow-polish/preview.html`（复用真实 style.css + Windows hero 壁纸，双击即可用本地浏览器打开）整页 + 菜单压便签角、球/胶囊两组放大截图核对，光晕消失、分离度足够；阴影外包络 38px < 窗口透明边距，无裁切
- [x] `docs/adr/0008` 记录决策（否决单层无接触影、否决继续元素级微调）

### Review（2026-09-27）

纯 CSS 改动：typecheck/vitest 不受影响（未跑，无代码路径变更）。浏览器截图验收通过。已打包装机：asar 校验含新 token、`index.html` 只引用新 CSS `index-Cdq09Tp8.css`（asar 里 13 个历史死 chunk 含旧色值，无引用不生效，属 `out/` 从不清理的既往现状）；分发副本 `Qink-Setup-0.1.0.exe` 已更新（15:07）；正式版已重启运行。

## UI 丝滑动效修复与还原（2026-09-27）

用户反馈：新设计的丝滑动效在新版本里没有还原，且存在不少显示 bug。以设计原型 `UI设计.html`（Qink · UI 重构预览）为设计基准逐项对照生产代码。注意两条边界：文字透明度（ADR-0007）与阴影四档 token（ADR-0008）是用户后来的明确反馈，**不**随设计稿回退；品牌 Q logo（M-logo 里程碑）不回退为原型占位 svg。

### 修复的显示 bug

- [x] **形态切换 216px 瞬移（主像）**：主进程 `qink:form-change` 输入侧用了新形态 inset（同管线下输入输出同源教训的变体），换窗等价于 x 不动，而贴纸锚（x+56）与球锚（x+272）差 216px——每次收起/展开球都凭空平移 216px。修法：形变编排改为纯渲染层——`#note.morphing` 过渡增加 `left`，贴纸边收缩边**滑向**球的元素位（窗口 x 全程不动成为承重墙），球在落点接棒；`setForm` 改 invoke（preload + 主进程 handle），展开先 await 切窗再揭幕，收起先切窗再让球接棒，杜绝换窗瞬间的可见错位
- [x] **展开形变吸附成硬切**：`offsetWidth/offsetHeight` 测量读数发生在贴纸可见后、起始帧前，触发一次带过渡的重算——起始帧自己触发过渡、被目标帧瞬间回弹。修法：探针阶段 `transition:none` 量自然尺寸并落定起始帧，`offsetHeight` 强制回流后再恢复过渡切目标帧
- [x] **min-height 托底破坏形变端点**：`#note` 的 `min-height:420px` 让 56px 起始/收束帧变成被托底的竖长条。形变期间临时 `min-height:0`，清理时恢复
- [x] **速记提交红裂缝闪现**：`gatherShards` 里 `fab.querySelector('svg')` 在生产抓到的是逾期红裂缝 svg（原型里那是 logo 字标），每次速记提交没逾期也闪红。改抓 `#fab .logo`，脉动关键帧与 logo 基础透明度对齐（0.9→1→0.9）
- [x] **展开瞬间底部被窗口裁切**：自适应高度目标高于持久化窗高时，展开形变期间贴纸底部超出窗口。展开起点先 `resizeNote(curW, targetH)` 撑窗
- [x] goals 区原生细滚动条（设计语言是零原生滚动条）→ 隐藏；`.task.completing` 折叠期间补 `overflow:hidden`（基础规则的 visible 是给完成圈透明热区的）

### 还原的动效细节（设计稿 → 生产）

- [x] 任务行 hover 底色 + 全宽铺出的负边距/内边距 trick（tasks `padding:0 8px` + task `margin:0 -8px;padding:0 8px;border-radius:8px`，文字位置不变）；提示行/归档日期对齐 24px
- [x] 完成圈按压反馈 `:active scale(0.85)` + transform 过渡
- [x] 拖起阴影抬升：`#note.dragging` 接 `--shadow-raised`（注释早已承诺、规则缺失）
- [x] 缓动曲线对齐设计稿：新增 `--ease-standard` token，速记胶囊/悬浮球光影过渡改回 220ms ease-standard
- [x] 菜单项 `:active` 底色

### 验证

- [x] typecheck ✅ · vitest 52/52 ✅（shatter 面积容差按随机抽样实测上界放宽到 1.005）
- [x] 端到端 `.scratch/ui-silk-restore/verify.cjs`（真实 out/renderer + 真实 out/preload，脚本扮演主进程）：**31/31 通过**——收起/展开各两轮逐帧采样：相邻帧最大位移 32.6px（丝滑滑行，无瞬移）、落点精确到球锚 x=272 宽 56、球接棒时贴纸仍在滑行（交接无空窗）、窗口 x 全程未动；速记提交红裂缝峰值 opacity 0；球形态速记落盘并在展开后出现在列表；归档开合正常；渲染零报错
- [x] 截图肉眼核对：贴纸排版（季月周层级/琥珀橙滚入/实色琉璃面）、球+速记胶囊、归档裂纹行
- [x] 打包装机：dist 安装包 16:06 构建 → 杀旧版 4 进程 → `/S` 静默安装 → asar 内容校验含 `ease-standard`/`morph-logo` 新代码标记 → 新版自启运行；分发副本已更新（16:07）。真实桌面上的手感（形变滑行、惯性投掷、速记碎和聚）待用户实测

### 拖拽排序核查与丝滑优化（2026-09-27，用户问询后）

用户担心拖拽换位被本次还原去除了。核查结论：**功能与动画从未被移除**——用 `.scratch/task-pin-sort/verify.cjs`（合成指针手势：按下/移动/松手/分区钳制/落盘不变量）对改动前后构建实测均 14/14 通过。借此把拖拽手感再优化一档：

- [x] 让位行过渡 260ms → 180ms 干脆缓出（追赶感是丝滑的敌人，让位要贴得住手）
- [x] 被拖行捏起 `scale(1.02)` + 跟手速度倾斜（±2.4° 钳制、0.28 低通平滑，快拖倾得多、停手自然回正）；松手滑向槽位时不带 scale/rotate，矩阵插值边滑边回正无跳变
- [x] `.task.drag-sorting` 加 `will-change: transform` 合成层提升（文字只光栅化一次）
- [x] `applyForm` 即发即忘 invoke 补 `.catch`（测试假环境无通道时不刷未处理拒绝）
- [x] 验证：typecheck ✅ · vitest ✅ · 拖拽验收 14/14 ✅ · 形变动效回归 31/31 ✅
- [x] 装机：首次打包遇杀毒瞬时锁失败（既有已知模式，重试即过）；16:19 包 `/S` 重装，安装 asar 与 win-unpacked **字节级一致**；分发副本更新（16:21）

## 开源上传 GitHub（2026-10-08）

- [x] 仓库卫生：.gitignore 泛化验收缓存规则（挡住 ~30MB electron-profile）、移除 .zcode/ 跟踪、清理文档中 12 处本机路径
- [x] 门面：README（中文，含便签/悬浮球截图）、MIT LICENSE、package.json 去 private 补 repository/license/author
- [x] 验证：npm test 52/52 ✅ · typecheck ✅；远端核对公开可见、MIT 识别、无缓存/敏感文件混入、本地与远端提交一致
- 仓库地址：https://github.com/Childho/Qink

## 产品×工程全面审查 · 第二轮（2026-10-09）

产出 `docs/review/06-product-audit-2026-10.md`。审查方式：4 路并行子代理深读 + 关键证据人工复核 + 真实使用数据取证 + 运行态观测（未启 dev，避免与正式版双写 data.json）。

**关键发现（详见报告）**：
- P0×2：①核心目标在唯一真实用户桌面当前全部为空（季/月从未写过、周目标停在 W40，今天 W41）——「天天被看见」落空，根源是翻篇后无善后；②主备双坏时静默清零并立即覆盖现场（store.ts 恢复链 + 启动自愈落盘）
- P1×5：非原子写+退出不 flush、删除无撤销（9/11 旧账）、毛玻璃已在 a3ffa6f 静默删除但 README/package.json 仍宣称（3 篇 ADR 未标废弃）、双击球展开可发现性×10 分钟自动收起复合风险、滚入任务无上限无老化（真实数据 6/7 为滚入旧任务）
- 9/11 五篇审查的 P1×4 一个月后零修复；main.ts 1088→1655 行、状态源渲染层测试为零
- 下一轮迭代 6 项（数据耐久→目标翻篇善后→删除撤销→球单击反馈→滚入老化→材质叙事对齐）；最终裁决：先做数据耐久三件套（存在性问题优先于价值性问题，目标善后需先经作者方案拷问）

## 迭代①数据耐久三件套（2026-10-09 交付，ADR-0009）

审查报告 P0-2 + P1-1 的修复：把「一次异常可能丢掉全部数据」变成结构性不可能。

- [x] `src/main/store-io.ts`（新建）：持久化核心，不依赖 electron、路径注入可测——原子写（`.tmp` + fsync + rename 顶替，主/备两份一致策略）、坏档留证（读不出/非对象 → 改名 `.corrupt` 保现场；主→备→空白恢复链；ENOENT=首次运行不打扰）、退出冲刷（同步版原子写，清防抖定时器）
- [x] `src/main/store.ts` 重写为接线层（API 不变：loadData/getData/setData/queueSave/defaultData，新增 flushPendingSync 与 LoadOutcome）
- [x] `src/main/index.ts`：双坏时原生对话框告知用户（坏档位置 + 已从空白开始）；`before-quit` 冲刷挂起的防抖写
- [x] `tests/store.test.ts`（新建 10 例）：恢复链全分支、坏档逐字留证、防抖合并、双写一致、rename 顶替、无 .tmp 残留、冲刷同步性与幂等
- [x] 验证：typecheck 零错误 · vitest 62/62（52 旧全绿 + 10 新）· `npm run build` ✅
- **未做运行态装机验证**：安装版正在运行且与 dev 共写同一 data.json（既有教训），完整首启/退出路径留待下次打包装机一并验证（读取旧版合法 JSON 走 source:'main' 正常路径，无迁移动作）。装机前需 `npm run package`（带两个镜像变量）。

### Review（2026-10-09）

三件套对应审查三证据点逐一闭环：`store.ts:62` 非原子 writeFile → tmp+fsync+rename（store-io.ts writeFileAtomic/Sync）；`store.ts:36`+`index.ts:43` 双坏静默清零覆盖现场 → 留证 .corrupt + 对话框 + 恢复链单测钉住；`index.ts:50-52` 退出只置标志 → before-quit flushPendingSync。M4 真实事故场景（文档目录被外部删、备份独活）有专门用例。设计取舍（fsync 成本、Windows 强关机由原子写兜底、schema 校验另案）记入 ADR-0009。

## 迭代②「图标消失」防御加固 + 现场诊断日志（2026-10-09 交付）

装机用户反馈「图标没过一会就消失不见了」+ 截图（桌面只剩悬浮球）。诊断：代码层排除托盘 GC/自隐藏/主进程崩溃路径后锁定 4 假设——H1 用户把「贴纸收成球」当消失（产品问题，即审查迭代④）、H2 睡眠/锁屏/显示器变化后透明窗掉渲染、H3 渲染层死亡成僵尸（透明窗=物理级隐形）、H4 整进程退出。H3 用红→绿反馈环实锤并修复（`forcefullyCrashRenderer` 临时触发器，已删）：崩溃后渲染层无人救、窗口永久隐形；修复后 123ms 自愈。

- [x] `src/main/diag.ts`（新建）：现场诊断日志——stdout+`userData/qink.log` 双写、512KB 启动轮转、永不抛错；记 boot/quit/win-hidden/崩溃/自愈/电源/显示器/形态切换
- [x] 渲染层死亡自愈：`render-process-gone` → reload（UI 无状态、数据在主进程，无损）；60s 内 >3 次连崩退避停手防崩溃风暴
- [x] H2 防御：`powerMonitor` resume/unlock-screen → 轻推重合成（宽度+1 复原）+ `display-metrics-changed`/`display-removed` → 回钳主显示器工作区（`reclamp`，位移留痕）
- [x] H4 留痕：`uncaughtException`/`unhandledRejection` 落日志后继续运行（小组件可用性优先）；`child-process-gone`（GPU）留痕
- [x] 诊断通道：托盘「打开日志文件夹」菜单；渲染层上报 `renderer-boot`（形态/任务数）与 `setForm` 原因（idle/close-btn/escape/dblclick/menu-archive）——下次现场报告直接对时间线分辨 H1/H2/H3/H4
- [x] 验证：红灯（崩溃后无 renderer-boot 复现僵尸）→ 绿灯（123ms 自愈）→ typecheck · vitest 62/62 · 冒烟启动无错误、qink.log 正常落盘
- **诚实的边界**：睡眠唤醒/锁屏路径本机无法安全模拟，轻推重合成按社区标准做法实现、未经真机睡眠验证；H1（球单击零反馈）是产品问题留待审查迭代④；**尚未打包装机**（与迭代①一并打包）

### Review（2026-10-09）

修复逻辑落在主进程（Electron 事件接线），vitest 无合适测试缝（无 electron 运行时），回归验证走「临时崩溃触发器红→绿」实跑闭环，触发器已删（`grep DEBUG-crash-loop` 零命中）；诊断日志的形态/原因事件是下次分辨四假设的唯一现场证据，装机后第一件观察事项。

## 迭代③托盘置顶/取消置顶 + 幽灵菜单项清理（2026-10-09 交付）

用户需求：删除审查确认的幽灵菜单项「显示贴纸」（右键菜单行为与托盘左键单击完全重复，仅剩抬前效果）；新增托盘「置顶」复选项——贴纸/球浮在所有窗口上方，Win+D 显示桌面也压不住。

- [x] 删除托盘「显示贴纸」菜单项（`showNote()` 保留：托盘左键与二次启动唤醒仍在用）；托盘菜单改为按状态构建（`buildTrayMenu`），置顶切换后整体重建刷新勾选态
- [x] 置顶状态机（`setAlwaysOnTopState`/`applyAlwaysOnTop`）：`setAlwaysOnTop(on, 'screen-saver')` 最高 z 序层级；`settings.alwaysOnTop` 持久化（可选字段，老数据无字段=关；默认关保持出厂行为）
- [x] Win+D 防御：「显示桌面」会最小化包括 topmost 在内的所有窗口 → `minimize` 事件里置顶开启时立即 `restore()` 并重申层级；本应用无边框无任务栏项、无用户主动最小化入口，不误伤
- [x] 状态源反向同步（承重墙）：渲染层每次编辑全量推送、主进程对 settings 整体替换——托盘切换后主进程 `webContents.send('qink:always-on-top')`，渲染层 `onAlwaysOnTop` 更新本地 data，否则用户下一次任何编辑就把置顶状态悄悄冲掉
- [x] 验证：typecheck 零错误 · vitest 62/62 · 运行态实测（停装机实例 → 备份 data.json → alwaysOnTop=true 启动 dev）：窗口 TOPMOST 样式位在位；PowerShell ToggleDesktop（Win+D 程序等价物）两轮后窗口仍置顶、可见、未最小化；退出后 alwaysOnTop=true 落盘；原始数据已恢复、装机实例已重启
- **未验证/边界**：真实键盘 Win+D（与 ToggleDesktop 理论等价，待用户装机后确认）；托盘右键勾选交互无法程序化模拟（代码路径经审查）；restore 理论上可能有一帧闪烁（便签小，实测无感）；**尚未打包装机**（与迭代①②一并打包）

## 打包装机 0.2.0（2026-10-09 13:16）

迭代①②③随版本 0.2.0 一并装机。版本号 0.1.0 → 0.2.0（三迭代实质变更 + qink.log boot 行记版本可验证装机生效）。

- [x] 打包：双镜像变量一次通过（本次未遇杀毒锁）；产物 `Qink-Setup-0.2.0.exe` + Portable + blockmap
- [x] asar 内容校验：`qink:always-on-top` 通道 / `screen-saver` 层级 / `onAlwaysOnTop` 监听 / store-io 原子写 / diag 全在包内；「显示贴纸」已清除
- [x] 装机：杀旧版 4 进程 → `/S` 静默安装 → exe 版本 0.2.0 → 自启运行（4 进程）
- [x] 验证：qink.log boot `{"ver":"0.2.0"}`；renderer-boot form=ball tasks=7；数据完整（7 任务、alwaysOnTop 未设=关，尊重老数据）
- [x] **托盘置顶勾选已被用户实测**：dev 验证窗口内 qink.log 留下两条 `[pin]` 切换记录（13:00:42 off → 13:00:47 on），事件、持久化、勾选态全部正常
- [x] 分发副本更新：`E:\下载\Qink-Setup-0.2.0.exe`（旧 0.1.0 副本已移除）
- **待用户确认**：真实键盘 Win+D 效果（ToggleDesktop 程序等价物已通过）

## 失焦自动收起（blur-collapse，2026-10-11 交付）

用户需求：贴纸展开期间点击页面外区域（桌面/其他应用）→ 自动收起成悬浮球。开发于 mac 环境（Windows 装机验证待做）。

- [x] 主进程 `win.on('blur')` 事件源：note 形态失焦 → 250ms 挂起后 IPC `qink:blur-collapse` 推送；到期二次核对焦点（250ms 内点回不收）；devtools 抢焦点不收（调试常态）
- [x] 挂起可撤销（承重墙）：托盘点击/第二实例抬前（`showNote`）与右键托盘弹菜单都发生在 blur 之后——不撤销则「点托盘聚焦贴纸」会被误判成「点外部」反把贴纸收掉；Windows 托盘 click 松开才发，250ms 覆盖绝大多数点击时长
- [x] 渲染层：收通知 → `closeMenu()`（外部点击到不了页面 click 监听）→ `setForm('ball','blur')`，与手动 ×/Escape/M16 空闲同路（含落盘与 `form {by: blur}` 诊断留痕）
- [x] 刻意不做输入框/归档排除（与 M16 不同）：blur 本身就是「人已离开」信号；速记半截内容是 DOM 状态，形变不销毁 DOM，展开即恢复零损失
- [x] spec：`.scratch/blur-collapse/spec.md`（含决策表）
- [x] 验证：typecheck 零错误 · vitest 62/62 · mac 运行态实测（qink.log 时间线）：启动后自然 blur 收起 → 用户双击球展开（by:dblclick）→ 再 blur 收起，两收一展全链路留痕；noteMode=ball 落盘跨重启生效
- **未验证/边界**：Windows 托盘左键（click 抬前撤销）与右键（菜单弹出撤销）需真鼠标，代码路径经审查未实跑；~~打包装机待做（与下次迭代合并）~~ → 0.3.0 安装包已随暖纸换肤一并产出（2026-10-11，mac 交叉打包），装机与托盘两路径待用户在 Windows 实测

## 暖纸换肤 warm-restyle（2026-10-11 交付于分支 feat/warm-restyle）

用户认为 UI 过于简约普通，参考其个人网站配色（奶油米 #f0edda + 墨橄榄 #4f5134 + 砖橙 #c96442 + 卡其 #ded6b6）做特色化。grilling 两轮逐题确认，spec 见 `.scratch/warm-restyle/spec.md`。核心：换 token + 少量点缀，不动版式/几何/交互；毛玻璃被用户明确否决（lessons 2026-10-11）。

- [x] `style.css :root` 色板换值（spec 映射表）+ `--amber/--amber-ink` 改名 `--accent/--accent-ink`（文件内机械替换）
- [x] hairline/勾边/阴影四档/shatter 碎屑裂纹 换橄榄墨同源 `rgba(63,65,38,…)`，浓度与结构不动（ADR-0008 框架内）
- [x] 衬线：新增 `--font-serif`，应用于 `.gtext`（配 `--fg-strong #3f4126`）与 `.plabel`；ghost 引导语经 `.goal:not(.ghost) .gtext` 排除（实现期拦截的泄漏）
- [x] 点缀：任务行 hover 淡卡其、收起钮 hover 砖橙、拖起行暖底、速记胶囊微卡其底（composer 无底可上，暖化随 token 达成，裁定留痕 ticket 02）
- [x] `--violet`/`--danger` 不动（红>紫>橙语义层级保辨识度）
- [x] 验收：typecheck 零错误 · vitest 62/62（四轮）· 产物 CSS 断言（新值 7 命中/旧值 0）· mac dev 截图（`.scratch/warm-restyle/evidence/note-form.png`：奶油底/衬线目标/砖橙滚入/置顶紫全对）· 状态矩阵不回归
- [x] code-review 两轴评审 + 修复（commit d0a3ddf）：阴影注释如实化（线影墨 --fg-strong 同源、与正文墨分档）+ ADR-0008 修订注；`.quick` 微卡其底落地点缀④；shatter 墨色注释。评审怀疑的 quarter font-family 死声明核实为 ghost 排除的承重墙，保留
- [x] Windows 装机：0.3.1 已在本机安装并启动（2026-10-13）；SimSun 小字观感与真实壁纸效果仍待用户主观验收（回退路线：仅 .gtext 衬线）

### Review（2026-10-11）

分支 feat/warm-restyle 5 提交（96706fc 立项 / 427684a 色值层 / b3f8826 排印层 / 862d1bf ticket 关闭 / d0a3ddf 评审修复），未合入 main。运行态实测顺带验证 blur-collapse 全链路（blur 收球→双击展开→× 收起，diag 三事件）。种子验证插曲：一条非法形态的 dueAt（明天+时刻）被 dueStatus 防御分支正确判 future，非缺陷。现场管理：data.json 备份→逐字节还原（sha 一致）、临时文件清场、无孤儿进程。待用户：真机看衬线观感与 hover 手感；合并与装机节奏待定。

## Bug 修复：已完成清单翻到前一天会退出（2026-10-13）

- [x] 建立真实 Electron 渲染页复现：打开已完成清单→用鼠标点击“前一天”，断言日期切换且清单仍打开
- [x] 修复导航点击导致的清单意外退出：点击按钮触发整行重绘后用原始事件路径判断是否点击在清单内，避免 `target.closest()` 查询已更新 DOM
- [x] 验证：`.scratch/archive-navigation/verify.cjs` 先红后绿；`npm test` 62/62；`npm run typecheck` 通过

### Review

根因是翻日时按钮同步从 DOM 移除，真实鼠标点击仍继续冒泡；关闭判断沿着已变更的 DOM 查找祖先，把清单内点击当成外部点击。现在改用点击事件原始传播路径判定。红灯时记录到按钮最初属于 `.archive`，冒泡时已脱离 DOM，但事件路径仍包含 `.archive`；修复后同一真实鼠标复现保留清单并展示前一天记录。

## Bug 修复：右键菜单靠屏幕边缘被截断（2026-10-13）

- [x] 隔离 Electron 复现：菜单 224px > 悬浮球窗口 184px，底部 40px 被裁切；检查贴纸/任务菜单及其他浮层
- [x] 菜单按桌面工作区定位，临时扩展透明窗口；球原位不动，关闭后恢复；保留暖纸样式和原操作
- [x] 修复同类边界问题：惯性投掷重复扣边距、窄屏贴纸宽度越界、透明窗口虚胖尺寸误读
- [x] 运行针对性复现、完整测试、类型检查和构建检查

### Review

隔离 Electron 复现从失败（menuBottom=224 > viewportHeight=184）转为通过（menuBottom=228 ≤ viewportHeight=232）；截图 `.scratch/menu-clipping/menu-visible.png` 可见最后一项「退出 Qink」。脚本同时验证球的屏幕位置不变、字号菜单项可执行、关闭后窗口恢复 184px。`npm test` 67/67、`npm run typecheck`、`npm run build`、`git diff --check` 均通过。贴纸/任务菜单共用同一定位入口；托盘菜单由系统定位，速记胶囊已有两侧预留。未做装机版真机手点验收。

## 发布并安装 0.3.1（2026-10-13）

- [x] 将版本号从 0.3.0 升到 0.3.1
- [x] 完整测试、类型检查并按双镜像配置打出 Windows 安装包
- [x] 安装到本机，启动后核对安装版本；复制安装包到 `E:\下载`

### Review

`npm test` 67/67、`npm run typecheck` 通过；双镜像配置下 `npm run package` 成功生成 Windows x64 安装包。`E:\下载\Qink-Setup-0.3.1.exe` SHA256 为 `6B236986195FB53D79D378FBBED47AAB6B526F287FB9272DA2C9A6F4C0750393`，与 `dist\Qink-Setup-0.3.1.exe` 一致。静默安装退出码 0；`%LOCALAPPDATA%\Programs\Qink\Qink.exe` 版本为 `0.3.1.0`，安装后启动成功。

## 0.4.0 · 外部写入热重载 + qink-tasks skill（2026-10-21）

grilling 两轮共识（用户逐题确认）：AI 直写 data.json 通道 + Qink 热重载感知；skill 全功能（读/加任务含 dueAt/写季月周目标/勾完成/删任务）；追加+去重默认、破坏性操作两级确认；撞车规则「Qink 未落盘编辑优先」；skill 放 `.agents/skills/qink-tasks/`（git 可跟踪）；0.4.0 发 GitHub release。

- [x] Qink 热重载：store-io 外部监听（目录级 fs.watch 过滤 data.json、250ms 防抖、内容相等跳过=回环抑制、防抖挂起时本轮放弃、坏 JSON 忽略不隔离）→ 主进程推送 `qink:data:external` → 渲染层换数据源 render()（不 persist）
- [x] preload `onExternalData` + env.d.ts；diag `external-reload` 留痕
- [x] tests/store.test.ts 新增监听用例（真实临时目录+真实定时器惯例）
- [x] skill `.agents/skills/qink-tasks/`：SKILL.md + scripts（read/add/complete/delete/goal/replace；原子写复刻+双写备份+形状校验+去重+写入后核验重试；--yes 破坏性门槛）
- [x] 纯函数奇偶校验测试：脚本内复刻的 dueAt/periodKey 算法 vs src/shared 源实现钉死一致
- [x] 端到端 verify（内存种子，不碰用户数据）：外部写 → 渲染层 DOM 更新 → **由 dev 真机实测替代（见 Review），未另写 verify.cjs**
- [x] dev 真机热重载实测（备份 data.json → 加标记任务 → qink.log external-reload 留痕 → 清理）
- [x] 0.4.0 打包装机：asar 校验新通道、装机后活体实测（装机版运行中脚本写入 → 贴纸实时长任务）
- [x] ADR-0010、README AI 集成节、progress/lessons/memory 同步
- [x] git main 提交推送 + GitHub release v0.4.0（Setup + Portable 双包，代理 127.0.0.1:7897）+ 分发副本 `E:\下载`

### Review（2026-10-21）

**验证链**：typecheck 零错误 · vitest 82/82（67 旧 + 5 监听 + 10 奇偶）· skill 命令链隔离冒烟（add 去重/goal 周期键/complete/delete 无 --yes 拒绝 exit 2/--yes 放行）· **dev 真机**：贴纸展开态脚本直写 → qink.log `[external-reload] tasks:20` + 屏幕截图肉眼确认「热重载验证·AI直写」boot 渲染为紧急红置顶、「第二条实时验证」运行中实时长出为常规墨绿（视觉模型读图确认）· **装机版 0.4.0 生产终验**：运行中 add→delete 往返，两次 external-reload（20→19），数据 SHA **字节级零残留**，qinkRunning 探测正确。

**实现要点**：监听目录而非文件（原子写 rename 顶替会晃掉文件句柄监听）；回环抑制用「内容与内存一致即跳过」天然达成，无需自写标志位；`writing` 标志防落盘进行中把旧内容灌回；skill 奇偶校验测试把复刻算法钉死在 src/shared 源实现上（改 shared 不同步 skill 会红）。

**现场管理**：测试全程 data.json 事前备份（SHA 09ba29…）、事后主文件+AppData 备份双还原（三份 SHA 一致）、noteMode 用户偏好（ball）原样保留；dev 孤儿 electron 进程每轮清理；装机版 0.4.0 已重启运行。

**已知边界**（ADR-0010 已录）：外部数据不弹提示（安静是产品性格，诊断在 qink.log）；skill 探测 Qink 运行按 Qink.exe（dev 的 electron.exe 不识别，只影响提示语不影响写入）；真撞车（300ms 窗口）外部写入丢一轮由脚本核验重试兜底。

## 截止时间升级 · 滚轮 / 日历 / 可选时刻 + 到期三幕动效（2026-12-05 开工）

grilling 三轮共识（用户逐题确认 Q1–Q19），spec 见 `.scratch/due-picker/spec.md`（取代 task-due-time/spec.md 中「修订关系」表列出的条款）。一句话：设定时间从只能打字升级为打字 / 滚轮 / 日历三条路，任意日期可带可选时刻（默认不设、默认不显示）；到期反馈升级为只在切换那一刻上演一次的三幕（发丝纹 → 贯穿裂缝 → 掉一块），红线不变（无通知 / 声音 / 循环闪烁）。

- [x] ① 纯逻辑：`src/shared/due.ts`（到点时刻统一判定、`parseDueParts`、草稿步进、`calendarWeeks`）、`dates.ts` 导出、单测、qink-tasks `qink-core.mjs` + parity 同步（2026-12-05 完成：单测 91→128）
- [x] ① 窗口横向让位：`placeContextMenu` + `qink:menu-place` 应用 x/width（月历弹层比菜单宽一倍，现机制只扩高不扩宽）（2026-12-05 完成：新增 5 例）
- [x] ② 编辑区与日历：`src/renderer/src/due-edit.ts`（草稿、滚轮、打字、默认收起的小钟表时刻块）、`#calendar` 弹层、CSS、`main.ts` 挂点、端到端 `.scratch/due-picker/verify.cjs` 69 项（2026-12-05 完成；验收修掉 4 处：编辑期间行高锁定 + 单行省略、占位文字截断、选中高亮暖色、日历下方放不下翻到上方）
- [x] ③ 动效：`src/renderer/src/due-fx.ts`（行两幕、球三幕与碎片、痊愈）、断口红圈、对账与掐点定时、补播（2026-12-05 完成：端到端 105 项；审查抓到 4 个测试查不出的问题并修掉——见 lessons 12-05 第 8、9 条）
- [x] ④ 验证：端到端、Windows 真机、打包装机（2026-12-05 完成：0.5.0 装机；装机验收抓到并修掉三个窗口位置老问题，详见下方 Review；**编辑手感与动效观感自动化走不到，留给用户亲手**）
- [x] ⑤ 文档：旧 spec 与 ADR-0010 补修订注、`CONTEXT.md` 术语、README、AGENTS.md 状态行、progress/lessons（2026-12-05 完成）

### Review（2026-12-05）

**验证链**（同一台机器，Windows 2560×1440 @110%）：typecheck 零错 · vitest 131/131 · 开机竞态脚本 `verify-ball-boot.cjs` 3/3 · 端到端 `verify.cjs` 105/105（真实渲染层 + preload + 构建产物，主进程是桩）· **真实主进程集成 `verify-main.cjs` 三场景 10 / 14 / 14**（数据目录改指临时沙箱后直接加载 `out/main/index.js`，在真实系统窗口上验：球形态开机竞态、拒收尺寸上报、形态切换落盘、月历贴右缘钳回屏内、窄贴纸向右让位 124px 且关闭原样还原、选日期落盘）· 装机版：安装启动数据完好、skill 热重载（`external-reload` tasks 20→23）、带时间任务置顶排序与时刻徽标、两轮展开收起位置零漂移、重启位置不变、用户真人拖拽后存储位置 = 窗口真实位置。

**装机验收的副产品——三个窗口位置老问题**（都不是本期功能引入的）：
1. **球形态开机竞态**（0.4.0 起就有）：盯着贴纸的观察者首次回调在 `form` 赋值前入队，rAF 执行时不复查，把贴纸尺寸报了上去——开机慢时（首次启动 / 冷缓存）窗口变成贴纸大小、球被拽到贴纸的右缘线上。qink.log 里过去几周窗口左缘长期停在 1700 上下（1965−272≈1693 这条线附近），与此吻合（推断）。修：渲染层启动闸 `booted` + 发射时复查；主进程球形态拒收 `qink:note-resize`。
2. **位置取整漂移**：110% 缩放下设 1946 读回 1945，每次开机两轮往返漂 2px（装机实测 2218→2216）。修：主进程以账本为真值 `winPos()`，回读落在容差内算回声 `isPosEcho`（±2）。
3. **形态切换后存储坐标不换算**：窗口左缘不动就不触发 move 事件，收起后存的还是贴纸坐标，重启球偏左 216px（272−56）。修：`qink:form-change` 末尾补 `savePosition()`。

**自动化走不到的**：桌面操作工具对 Qink 的透明小窗截不了图，且每点一次必触发失焦收起——编辑区真机手感、动效观感、真实桌面合成（缺块处露壁纸）没有自动化证据，像素层面只有同机同产物的端到端截图。

**现场管理**：用户数据装机前独立备份（`文档\Qink\_backup-20261205-before-0.5.0\`，校验值核对）；验收用的「验收·」前缀测试任务全部清除，收尾逐字段对比——与装机前备份只差球的位置（用户自己拖的）；球留在用户最后放的位置。
