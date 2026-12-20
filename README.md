# CAD Teaching Workbench · 工程制图三维教具

**选中技能，上传工程图，点击发送。无需编写提示词。** 从制图课本上的组合体到桥涵断面、木作详图和房屋平面图，只要图上能读出形体，Agent 就会按图生成一份可以**旋转、分步搭建、剖切和做读图练习**的离线网页。

[下载已发布的互动示例](https://github.com/Mickeyto/cad-teaching-workbench/releases/latest/download/workbench.html) · [下载 Skill 安装包](https://github.com/Mickeyto/cad-teaching-workbench/releases/latest/download/cad-teaching-workbench.zip) · [查看发布记录](https://github.com/Mickeyto/cad-teaching-workbench/releases)

![阶梯槽座，左侧为四孔实体，右侧为沿前排孔心切开的剖视图](docs/part.png)

**先试一道题。** 俯视图有四个圆，为什么主视图只看得到两组孔壁虚线？用浏览器打开下载的 `workbench.html`，在「阶梯槽座」里点原图上的 **3**，再点「切开看看」。切面在 Y = −14 mm 时穿过前排两个孔。改成 0，再改成 14，就能看出哪些孔从正面看会重合。

**当前开发版本为 v1.6.0。** 本地构建的安装包是 `dist/cad-teaching-workbench.zip`，配套示例是 `dist/workbench.html`。上方的 GitHub 链接指向最近一次公开发布。各版本功能及操作步骤见[版本说明](docs/versions.md)。

## 安装

只看示例时，用浏览器打开 `workbench.html` 即可。要**用自己的图纸生成课件**，请在本机准备好 Python 3.11–3.14，再按所用的 Agent 选择下面一种安装方式。首次运行时，Agent 会检查 CAD 依赖。缺少依赖时，需要允许它联网安装到当前工作目录的 `.venv/cad-classroom`。

已安装旧版的用户，请先更新技能，再新开对话试试[只发图纸](#只发图纸生成课件)。手动安装时请更新整个技能目录，保留自己修改过的文件副本。

### 在 Codex 中安装

复制这句话发给 Codex，安装后重启 Codex。

```text
$skill-installer 请安装 https://github.com/Mickeyto/cad-teaching-workbench/tree/main/skills/cad-teaching-workbench
```

也可以解压 [Skill 安装包](https://github.com/Mickeyto/cad-teaching-workbench/releases/latest/download/cad-teaching-workbench.zip)，将整个 `cad-teaching-workbench` 文件夹放入 Codex 的技能目录。安装后检查入口文件的位置。

| 系统 | 入口文件 |
| --- | --- |
| macOS、Linux | `~/.codex/skills/cad-teaching-workbench/SKILL.md` |
| Windows | `%USERPROFILE%\.codex\skills\cad-teaching-workbench\SKILL.md` |

### 在 WorkBuddy 桌面端安装

1. 下载 [cad-teaching-workbench.zip](https://github.com/Mickeyto/cad-teaching-workbench/releases/latest/download/cad-teaching-workbench.zip)，保留 ZIP 文件，无需解压。
2. 打开 WorkBuddy，点击左侧 **专家·技能·连接器**，选择 **技能**。
3. 点击 **添加技能 → 上传技能**，选中刚下载的 ZIP。导入后，在 **已安装** 中确认 `cad-teaching-workbench` 已启用。
4. 新建本地任务，在[对话框中选择技能](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Task-Bar) `cad-teaching-workbench`，附上图纸并点击发送。

[WorkBuddy 的对话安装](https://www.codebuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Skills-Market)仅适用于技能市场中的技能。请通过「上传技能」导入本项目的 ZIP。安装包结构已核对，尚未在 WorkBuddy 客户端实测从导入到生成课件的完整流程。

### 在其他 Agent 中安装

确认 Agent 能读取 `SKILL.md`、识别图纸、执行本地 Python 命令并写入工作目录。支持导入技能包的 Agent 可按其说明导入 ZIP。手动安装时，将解压后的 [完整技能目录](skills/cad-teaching-workbench) 放进该 Agent 的技能目录，保留 `SKILL.md`、`agents/`、`scripts/` 和 `assets/`。

## 只发图纸生成课件

1. 在 Codex、WorkBuddy 或其他兼容 Agent 中选中 **读懂图纸 · 三维教具工作台**（`cad-teaching-workbench`）。
2. 附上图纸并点击**发送**。可以直接试用[这张排水槽图](docs/drain-section.png)。同一个物体的不同视图可以一起发。
3. 打开返回的 `workbench.html`，对照原图逐步搭建，再切开验证。试用排水槽图时，横切槽身，看看为什么外高 480 mm、槽内却只有 380 mm 深。[查看这张图生成的模型与剖面](docs/drain-preview.png)

**忘写提示词也没关系。** 技能收到图纸后会自行判断图种、读尺寸并生成课件。非关键尺寸缺失时，会在「建模说明」标出教学假设。看不清关键结构时，会指出需要补充的局部或尺寸。

仅安装技能后，是否自动选中它取决于 Agent。拖入附件后仍需发送。如果客户端要求输入文字，选中技能后填「生成教具」即可。若图纸已经发出但没有触发技能，可在同一对话中选中技能并说「用刚才的图生成教具」。

### 想重点看某个地方时再补充提示

下面的 `$cad-teaching-workbench` 是 Codex 的调用写法。已在对话框中选中技能时，可以直接说想看什么。

```text
$cad-teaching-workbench 我是制图新生。请根据这张零件图生成三维教具，用三视图解释圆孔和虚线，再让我剖开验证。
```

```text
$cad-teaching-workbench 帮我把这张户型图变成立体房屋。从入户门开始，按原图讲清房间、门窗和楼梯，标出你假设的高度。
```

```text
$cad-teaching-workbench 帮我看懂这个箱涵断面，横着切和沿水流方向切分别能看到什么？
```

```text
$cad-teaching-workbench 启动示例工作台，我想先学会看剖视图。
```

Agent 负责识图、读尺寸和写建模规格。生成器用同一个实体生成投影、网格和分步讲解。老师可保留可编辑的 `part.json` 或 `floor.json` 及 `model.step`，给学生发一份 `workbench.html` 就能上课。学生端使用现代浏览器即可，无需安装 CAD 软件或 Python。

![楼梯间和阳台，剖开后能看见楼板留洞、两跑楼梯和下层平台](docs/stairwell.png)

在「楼梯间与阳台」中，转到左立面找上、下两块平台。打开「剖切演示」，选 X 轴并输入 1800，再数第一跑的踏步。想看窗台与栏板的区别，可以把 Z 轴切面从 1200 降至 500。

房间较多时，打开「平立面图 → 放大平面图」，可单独查看房名和门窗符号。用加减按钮缩放，点百分比还原。要照着模型画图，进入「课堂工具 → CAD 跟画」，选择平面图或立面图，从空白模板开始按提示输入命令。点「全部分步 ZIP」可下载每一笔完成时的 DXF。

## 支持范围

能做出什么，取决于图纸里的轮廓、尺寸和视图对应关系。下面列出常见的图纸和适合练习的内容。

| 输入 | 可以观察什么 |
| --- | --- |
| 制图课本截图、组合体、三视图、轴测图 | 分步叠加和切除形体，对照投影判断遮挡、虚线与缺失视图 |
| 机械零件图、剖视图 | 台阶、孔槽、内腔、回转体。点选特征，联动查看三视图、第一角投影展开、剖视图和断面图 |
| 梁柱、型材、桥涵、排水沟等断面图 | 按断面和长度生成一段构件，横切看壁厚与空腔，纵切看孔道如何贯通 |
| 管件、套筒、容器剖面 | 用轴线和内外径重建回转体，检查变径和流道 |
| 家具板件、木作榫卯详图 | 对照板厚与槽深，分清盲榫眼和贯穿孔 |
| 建筑平面、立面、剖面与节点详图 | 结合图纸定位墙柱、楼板、门窗、房间和标高。有依据时可补楼梯、阳台与局部矮墙 |
| 装配图、分解图 | 根据件号分件建模，按顺序分开、隐藏或单独观察，学习位置关系 |
| 等宽钣金件 | 逐道折弯、对照中性层展开长和中心线，输出成形 STEP 及展开 DXF |
| 点线面、截交和相贯题 | 调整坐标、倾角及偏心距，观察投影与轨迹。给定轮廓还可反求多种方格体 |
| 已有单实体或多实体 STEP | 直接观察实体、正投影和动态剖切。原始建模历史需要另行提供 |
| 无标注的单个等厚轮廓 | 可在网页中用「换张图纸」试做等厚板，内部闭环按通孔处理 |

在示例中选择「双孔箱涵」「同心异径管」或「木作榫眼」，试试沿不同方向剖切。只有连接符号的电路原理图、流程图或管线系统图还需要补充实体视图或截面，才能可靠地还原外形。

- 支持 PNG、JPEG、WebP、PDF 和 DXF 模型空间。DWG 预览另需可用的 `dwg2dxf`。多页 PDF 默认预览前 6 页，目标图在后面时可补充页码。带标注的完整图纸请交给 Agent 读图。
- 生成普通课件无需 Node.js。命令行轮廓快捷模式、附加预览 PNG 和 `--cad-steps` 需要 Node.js。直接从离线课件下载分步图纸只需浏览器。
- 原图缺少高度、深度或比例时，先看课件里的「建模说明」。教学假设和网格近似仅用于空间理解，加工或施工前需要按原图复核。
- 生成脚本在本机处理图纸。发送附件给 Agent 时遵循所用服务的数据设置。生成的 HTML 会内嵌选中的原图预览、讲解和建模规格，分享前请检查图签、姓名及项目资料。

<details>
<summary>本地试跑与开发</summary>

在仓库根目录运行下列命令。首次建模需要下载安装依赖，已有合适环境可跳过 `--setup`。Windows 请用可用的 Python 启动器替换 `python3`。

```sh
python3 skills/cad-teaching-workbench/scripts/workbench.py --setup
python3 skills/cad-teaching-workbench/scripts/workbench.py --doctor
python3 skills/cad-teaching-workbench/scripts/workbench.py --demo --out output/demo
```

直接打开 `output/demo/workbench.html`。若浏览器不允许打开本地文件，可运行下列命令，再打开输出的本机地址。按 Ctrl+C 停止。

```sh
python3 skills/cad-teaching-workbench/scripts/workbench.py --serve output/demo/workbench.html
```

更多命令和规格示例见 [SKILL.md](skills/cad-teaching-workbench/SKILL.md)。查看器已预先构建。修改 `web/` 后，在安装了 Node.js 和 npm 的环境中重新构建并测试。下面的测试命令使用 macOS 或 Linux 的虚拟环境路径。

```sh
npm ci --ignore-scripts
npm run build
npm test
.venv/cad-classroom/bin/python -m unittest discover -s tests -v
python3 tools/release.py
```

要同时生成安装包、配套示例和校验清单，运行 `.venv/cad-classroom/bin/python tools/classroom_release.py --out dist`。脚本会解压刚构建的安装包并用它生成全部示例。

</details>

## 许可

本项目公开供安装使用，自有代码暂未附开源许可证。第三方组件保留各自的许可和版权声明。查看器与随包脚本内保留 [Three.js](https://github.com/mrdoob/three.js/blob/r183/LICENSE) 和 [Earcut](https://github.com/mapbox/earcut/blob/v3.0.2/LICENSE) 的许可。中文预览字体的[来源与许可](skills/cad-teaching-workbench/assets/fonts/SOURCE.md)随安装包提供。
