# CAD Teaching Workbench · 工程制图三维教具

把机械零件图或房屋平面图发给装有这个 Skill 的 Codex、WorkBuddy 或其他兼容 Agent，得到一份可以**转动、逐步搭建、剖开、对照原图做练习**的离线网页。适合第一次学工程制图、很难从几根线想出立体形状的同学。

[下载 11 个互动示例](https://github.com/Mickeyto/cad-teaching-workbench/releases/latest/download/workbench.html) · [下载 Skill 安装包](https://github.com/Mickeyto/cad-teaching-workbench/releases/latest/download/cad-teaching-workbench.zip) · [查看发布记录](https://github.com/Mickeyto/cad-teaching-workbench/releases)

![阶梯槽座，左侧为四孔实体，右侧为沿前排孔心切开的剖视图](docs/part.png)

**先试一道题。** 俯视图有四个圆，为什么主视图只看得到两组孔壁虚线？用浏览器打开下载的 `workbench.html`，在「阶梯槽座」里点原图上的 **3**，再点「切开看看」。切面在 Y = −14 mm 时穿过前排两个孔。改成 0，再改成 14，就能看出哪些孔从正面看会重合。

## 安装

只看示例时，用浏览器打开 `workbench.html` 即可。要**用自己的图纸生成课件**，请在本机准备好 Python 3.11–3.14，再按所用的 Agent 选择下面一种安装方式。首次运行时，Agent 会检查 CAD 依赖。缺少依赖时，需要允许它联网安装到当前工作目录的 `.venv/cad-classroom`。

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
4. 新建本地任务，附上一张图纸，发送下面这句话。

```text
请使用 cad-teaching-workbench 技能，把这张图纸做成能旋转、分步搭建和剖切的三维教具，生成后打开 workbench.html。
```

[WorkBuddy 的对话安装](https://www.codebuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Skills-Market)仅适用于技能市场中的技能。请通过「上传技能」导入本项目的 ZIP。安装包结构已核对，尚未在 WorkBuddy 客户端实测从导入到生成课件的完整流程。

### 在其他 Agent 中安装

确认 Agent 能读取 `SKILL.md`、识别图纸、执行本地 Python 命令并写入工作目录。支持导入技能包的 Agent 可按其说明导入 ZIP。手动安装时，将解压后的 [完整技能目录](skills/cad-teaching-workbench) 放进该 Agent 的技能目录，保留 `SKILL.md`、`agents/`、`scripts/` 和 `assets/`。

## 上传图纸后怎么说

把图纸作为附件发给 Agent。下面的 `$cad-teaching-workbench` 是 Codex 的调用写法。在 WorkBuddy 中可将它换成「请使用 cad-teaching-workbench 技能」，其他 Agent 按各自的方式选择技能。

```text
$cad-teaching-workbench 我是制图新生。请根据这张零件图生成三维教具，用三视图解释圆孔和虚线，再让我剖开验证。
```

```text
$cad-teaching-workbench 帮我把这张户型图变成立体房屋。从入户门开始，按原图讲清房间、门窗和楼梯，标出你假设的高度。
```

```text
$cad-teaching-workbench 启动示例工作台，我想先学会看剖视图。
```

Agent 负责识图、读尺寸和写建模规格。生成器用同一个实体生成投影、网格和分步讲解。老师可保留可编辑的 `part.json` 或 `floor.json` 及 `model.step`，给学生发一份 `workbench.html` 就能上课。学生端使用现代浏览器即可，无需安装 CAD 软件或 Python。

![楼梯间和阳台，剖开后能看见楼板留洞、两跑楼梯和下层平台](docs/stairwell.png)

在「楼梯间与阳台」中，转到左立面找上、下两块平台。打开「剖切演示」，选 X 轴并输入 1800，再数第一跑的踏步。想看窗台与栏板的区别，可以把 Z 轴切面从 1200 降至 500。

## 支持范围

| 输入 | 可以观察什么 |
| --- | --- |
| 机械零件图、三视图、剖视图 | 台阶、圆孔、盲孔、内腔、回转体。点选特征，联动查看三视图、第一角投影展开、剖视图和断面图 |
| 建筑平面图、户型图 | 单层墙柱、楼板、门窗洞口、房间和标高。尺寸有依据时可补楼梯、阳台与局部矮墙 |
| 已有单实体 STEP | 直接观察实体、正投影和动态剖切。原始建模历史需要另行提供 |
| 无标注的单个等厚轮廓 | 可在网页中用「换张图纸」试做等厚板，内部闭环按通孔处理 |

- 支持 PNG、JPEG、WebP、PDF 和 DXF 模型空间。DWG 预览另需可用的 `dwg2dxf`。多页 PDF 请告诉 Agent 页码。带标注的完整图纸请交给 Agent 读图。
- 生成普通课件无需 Node.js，命令行轮廓快捷模式与附加预览 PNG 需要 Node.js。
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

</details>

## 许可

本项目公开供安装使用，自有代码暂未附开源许可证。第三方组件保留各自的许可和版权声明。查看器与随包脚本内保留 [Three.js](https://github.com/mrdoob/three.js/blob/r183/LICENSE) 和 [Earcut](https://github.com/mapbox/earcut/blob/v3.0.2/LICENSE) 的许可。中文预览字体的[来源与许可](skills/cad-teaching-workbench/assets/fonts/SOURCE.md)随安装包提供。
