# Pi-Roam-Project-Management

Pi Roam Coding 侧栏插件，用一张 `Requirements.md` 需求总表管理软件开发项目的全生命周期：范围、责任人、状态和验收标准都在同一张表里，依据与证据放在项目阶段目录里，变化保存在 Git 历史里。

- 插件标识：`pi-roam.project-management`
- npm 包名：`pi-roam-project-management`
- 默认只读；不注册独立 App，不建数据库，不自动同步，不推送远端。

## 功能

- **唯一需求表**：项目根目录 `Requirements.md` 是唯一事实源。固定十一列：需求编号、功能模块、功能点、功能描述、计划阶段、责任人、当前状态、备注、优先级、验收标准、需求来源。
- **表格浏览**：在 Coding 侧栏查看完整十一列，支持搜索、按列筛选与排序、横向与纵向滚动、固定需求编号和表头、调整列宽、临时拖动列序。视图调整不写回 Markdown。
- **项目新建**：在项目中心选择上级目录，填写唯一项目编号 `PXX` 和项目名称，在该目录下创建 `PXX-项目名称` 新文件夹并生成完整模板；可同时创建本地 Git 仓库并提交初始版本。已有目录缺少需求清单时只提示，不再原地初始化。
- **接手说明**：生成的 `Requirements.md` 在表格下方附带固定说明，写清楚先看哪些目录、每一列怎么填、怎么更新状态、证据放哪里，以及 Pi Agent 的权限边界。
- **Git 历史**：与清单并排查看当前工作区和最近提交；点提交查看只读快照。只显示当前分支可达的最近 200 次提交。
- **人工编辑**：浏览和编辑共用同一张网格。保存前必须填写 Git 提交说明，一次保存只提交 `Requirements.md`，不会顺带提交其他暂存文件；文件、分支或 HEAD 冲突时阻止保存。
- **导出**：按当前筛选和排序导出完整十一列 Excel；打印或 PDF 通过系统打印窗口完成。
- **项目中心**：列出本机目录和 Coding 项目，支持添加、搜索、常驻固定和移除入口。移除只清入口，不删除项目目录或 Git 历史。
- **旧项目兼容**：只读展示仅有旧版 `README.md` 总表的项目，旧 Git 快照按当时文件名读取；编辑始终只针对 `Requirements.md`。

## 环境要求

| 组件 | 要求 |
| --- | --- |
| Pi Roam | 1.12.0 或更高版本，已启用 Coding |
| Node.js | 26.15.1 或更高版本（安装依赖、检查和测试时使用） |
| Git | 2.34 或更高版本（初始化、编辑提交和查看历史时使用） |
| Chromium | 仅运行页面测试时需要；可用 `CHROMIUM_BIN` 指定可执行文件 |

插件运行时在 Pi Roam 服务端执行，不需要启动独立的 Web 服务或数据库。

## 仓库结构

```text
.
├── plugin.json / package.json / package-lock.json   插件清单、依赖与脚本
├── tsconfig.json / biome.json                       TypeScript 与格式检查配置
├── README.md / CHANGELOG.md / LICENSE
├── plugin.ts / contract.ts / web.tsx / server.ts       Pi 必需的根入口；plugin.ts 声明插件名称，其余转导出 src/
├── src/
│   ├── contract.ts / web.tsx / server.ts               接口与入口实现
│   ├── projects.tsx / board.tsx / requirements.tsx / editor.tsx
│   ├── split.tsx / scroll.tsx / column-move.ts / projects.module.css
│   ├── repository.ts / model.ts / guide.ts / template.ts
│   └── export.ts / timeline.ts
└── test/
    ├── fixtures/                                    模板与样张夹具
    ├── page.sh / run-node.sh                        页面测试宿主与 Node 选择脚本
    └── *.test.ts / *.test.tsx                       单元测试与页面测试
```

`plugin.json`、`package.json`、`README.md` 和 Pi 要求的四个根入口文件必须留在仓库根目录；入口实现与全部业务模块放在 `src/`，测试与夹具统一放在 `test/`。

## 安装

克隆仓库后进入目录，先安装依赖：

```sh
export PATH="$HOME/.local/share/pi/install/current/node/bin:$PATH" # 如果系统 Node 低于 26.15.1
npm ci --ignore-scripts
```

然后在 Pi Roam 的 Plugins 页面选择 **Add plugin**，填入本目录的绝对路径；或者执行：

```sh
pi-roam plugin install "$PWD"
```

更新插件时先拉取新提交；`package.json` 或锁文件变化后重新执行 `npm ci --ignore-scripts`，再到 Plugins 页面点击 **Apply**。不需要把源码复制到 Pi 的安装目录。

## 打开与使用

1. 在 Coding 左侧栏搜索 **项目管理**，或从会话的 **＋** 菜单打开；重复点击会聚焦已有标签。没有打开会话时，右侧抽屉提供同一个项目视图。
2. 在项目中心点击 **新建项目**，先选择用来存放项目的上级目录，再填写项目编号和项目名称。项目编号格式为 `P00` 至 `P99`，同一上级目录内不可重复；项目名称不能包含路径分隔符等非法字符。
3. 点击 **创建项目** 后，插件会在所选目录下创建 `PXX-项目名称` 新文件夹，并生成 `Requirements.md`、`.gitignore`、`S01–S03` 阶段目录、资料索引、原型和开发文档模板。`PXX` 同时写入需求表标题 `# PXX 项目名称 · 项目总览`，一个项目只使用这一个唯一编号。
4. 新建项目默认在项目内创建 `main` 分支并提交初始版本。所选上级目录位于已有 Git 仓库内时，不能为新项目单独创建仓库，可取消 Git 选项只创建文件。Git 身份缺失或提交失败时会回滚并删除本次创建的整个文件夹。
5. 已有项目通过 **添加项目 → 打开目录** 或 Coding 项目列表打开；没有 `Requirements.md` 的目录只给出提示，不会装入模板。也可从标题栏固定项目。面板只记住当前浏览器保存的本机路径。
6. 浏览不需要 Git。编辑要求项目根目录是 Git 仓库根目录、当前在本地分支、`Requirements.md` 已提交且工作区和暂存区都没有改动。

仅 **Pi 所有者且具备本机 Use 权限** 的用户可以使用。插件不读取 SSH 或远程机器，只访问本机已授权目录；请只打开可信项目。

## Requirements.md 与阶段目录

一项可独立验收的功能占一行。已分配的编号 `REQ-001` 不因改名、转期、修复或撤回而更换或复用；撤回时保留原行并把“当前状态”改为“已撤回”。

表格下方由 `<!-- pi-roam-project-management:maintenance:start -->` 和 `<!-- pi-roam-project-management:maintenance:end -->` 包围一段固定的接手说明。插件编辑只改单元格，不会改动这段说明。旧清单缺少说明时会显示提示和 **补充维护说明** 按钮，填写 Git 提交说明后只追加说明并单独提交；已有说明被手动改坏时不会自动重写。

阶段目录约定：

```text
项目目录/
├── Requirements.md             唯一需求总表（十一列）与接手说明
├── S01_产品定义/               来源索引、评审记录、原型、PRD、确认范围
├── S02_工程研发/               技术设计、源代码、构建与发布记录
└── S03_交付运维/               测试验证、版本交付、部署验收、使用手册、长期运维
```

标题使用 `# PXX 项目名 · 项目总览`，项目目录名使用 `PXX-项目名`，两处 `PXX` 保持一致。保持连续的 Markdown 表格，单元格内容单行，竖线写成 `\|`，空值保留空列，不要增加第二张表。

## 快速演示

仓库自带一份测试样张，可直接放到临时目录后用项目中心打开：

```sh
sample=$(mktemp -d)
cp test/fixtures/sample-requirements.md "$sample/Requirements.md"
printf '在 Coding → 项目管理 → 添加项目 → 打开目录中选择：%s\n' "$sample"
```

想看完整模板时，在插件中点击 **新建项目** 选择一个上级目录即可创建；模板夹具位于 `test/fixtures/template-requirements.md`（只有需求表部分，完整模板由插件生成）。

## 从旧项目迁移

新项目使用 `Requirements.md`。`README.md` 可作为普通项目说明；两者同时存在时只读前者。旧项目若只有合规的 README 总表，可只读浏览，但不能编辑。

若 `README.md` 只是总表，确认工作区干净且目标文件不存在，再在项目根目录执行：

```sh
git mv README.md Requirements.md
git commit --only -m "将需求清单独立为 Requirements.md" -- README.md Requirements.md
```

若 README 还包含说明文字，把标题和唯一需求表手动移到 `Requirements.md`，原 README 保留说明和链接，检查引用后提交，不改写历史。

## 编辑与 Git 提交

1. 在当前清单点 **编辑**。可先筛选再编辑，不影响未显示的行。单击目标单元格编辑，Tab 切换到下一格，Esc 撤销当前格的本次输入。
2. “当前状态”“优先级”“计划阶段”使用单选标签，并保留项目已有自定义值；计划阶段可搜索或新增。点 **新增需求** 填写功能点，已有编号固定，新编号顺延。
3. 点 **保存**，填写一行 **Git 提交说明**，再点 **保存并提交**。所有修改合并为一次 `git commit --only -m … -- Requirements.md`，其他已暂存路径不会一并提交。
4. 编辑期间若文件、分支或 HEAD 被外部改动，插件会阻止保存并提示核对。提交失败时保留编辑器内容；不执行强制重置。**草稿只保存在面板内存中**，离开前请提交或确认放弃。

提交使用本机 Git 配置和项目钩子，只在可信仓库中使用。插件不修改 Git 身份、不推送远端、不移动或改写正式评审标签。

## 权限与边界

- 所有写操作都要求 Pi 所有者且对该本机目录有 Use 权限。
- 主表最大 512 KiB，使用 UTF-8；不读取符号链接。
- Git 历史只展示 HEAD 可达的最近 200 次提交；只读快照不追踪旧表路径、嵌套仓库或未纳入 Git 的附件。
- 当前版本不提供版本对比和阶段导航。
- 发现疑似敏感资料、冲突或格式错误时先停止核对，不要绕过检查。

## 开发与测试

在仓库目录执行：

```sh
npm run format
npm run check
npm test
npm run test:page
```

- `npm run check`：TypeScript、Biome 和 `pi-roam plugin check .`。
- `npm test`：模型解析与回写、仓库读取与历史、新建项目与回滚、接手说明、编辑提交与冲突保护、导出。
- `npm run test:page`：使用临时测试实例和真实 Chromium 验证项目中心、权限拒绝、浏览与筛选、列宽与滚动、编辑提交、新建项目入口和空目录提示。没有自动发现浏览器时先设置 `CHROMIUM_BIN`。测试宿主建在系统临时目录，不依赖外层目录。

主要文件：

| 文件 | 作用 |
| --- | --- |
| `src/plugin.ts`、`src/contract.ts`、`src/web.tsx` | 插件声明、Reader 契约、Coding 侧栏入口 |
| `src/server.ts`、`src/repository.ts` | 权限检查、项目定位、读取与 Git 操作 |
| `src/guide.ts`、`src/template.ts` | 接手说明和初始化模板 |
| `src/model.ts`、`src/export.ts`、`src/timeline.ts` | 表格解析与回写、Excel/PDF 导出、提交时间线 |
| `src/projects.tsx`、`src/board.tsx`、`src/requirements.tsx`、`src/editor.tsx` | 项目中心、新建项目、清单和编辑器界面 |
| `src/split.tsx`、`src/scroll.tsx`、`src/column-move.ts` | 分栏、滚动按钮、列宽与列序交互 |
| `test/` | 单元测试、页面测试、夹具与 `test/page.sh` 宿主脚本 |

版本变化见 [CHANGELOG.md](CHANGELOG.md)。

## 许可证

本项目采用 [MIT License](LICENSE) 开源。你可以自由使用、复制、修改、合并、发布、分发、再许可和销售本软件，唯一要求是保留版权声明和许可声明。软件按“原样”提供，不附带任何担保。
