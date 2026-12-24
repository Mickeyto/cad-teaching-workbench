# 教学工具

## 尺寸复核和参数实验

对照图上原始标注、相邻视图和独立尺寸链。DXF 检查报告的 `measurements` 保留原始单位，`different` 表示覆写数字与量测值不同。先核单位、标注倍率、取整和公差。图片、PDF 由宿主读图，模糊处局部放大或标作待辨认。不要据图像像素声称得到了工程精度。

规格顶层可选字段示例，索引从 0 开始，长度均以 mm 计。

```json
{
  "dimension_checks": [
    {"name":"总长","target":"size.x","value":92,"chain":[14,64,14]},
    {"name":"前排孔径","target":"features.2.diameter","value":10,"source":"marked","tolerance":0.01},
    {"name":"后排孔径","target":"features.3.diameter","source":"unclear"}
  ],
  "experiments": [
    {"name":"四孔直径","targets":["features.2.diameter","features.3.diameter"],"values":[6,16]}
  ]
}
```

- `size.x/y/z` 比较成品包围盒，点路径比较几何参数。减料刀具可超出外形，别用刀具高度冒充槽深。`source` 可取 marked、estimated、assumed、unclear。后者允许未知值。默认比较阈值 0.01 mm 仅用于提示。
- 有冲突先定位证据，修改相应几何或错误读数再生成。保留未解决的分歧及其影响。课件可导出复核规格，`dimensions.json` 是本次比对结果。不要根据相符状态推断图纸正确。
- 最多 3 组、每组最多 4 个试值，每次独立重建一组初值相等的参数。先选有余量的示例，验证实体有效。参照 `assets/slot.json`。

## 纯画法几何题

只有几何条件而没有完整零件时，按题意使用下面对应的规格，和普通零件一样运行 `--spec`。可附 `--source` 和 `teaching_notes`。输出交互实验页与 `geometry.json`，不输出 STEP。按需替换为实际题设，禁止用示例值冒充题图读数。

```json
{"kind":"geometry","name":"求线段实长","exercise":"space","points":[[15,15,15],[60,47,50],[18,51,6]]}
```
```json
{"kind":"geometry","name":"圆柱截交","exercise":"sectionCurve","radius":26,"height":106,"tilt":34,"offset":0}
```
```json
{"kind":"geometry","name":"正交相贯","exercise":"intersection","radius":26,"second_radius":19,"offset":0}
```
```json
{"kind":"geometry","name":"轮廓反求","exercise":"inverse","front":[3,2,2],"top":[[1,1,1],[1,1,0]],"left":[2,3]}
```

- 点线面按 A、B、C 三点的 XYZ 坐标。截交平面为 z = x tan(tilt) + offset，角度用度，圆柱中心在原点，轴沿 Z，仅支持不越端面的圆、椭圆。相贯用 Z 柱和沿 X 方向的横柱，横柱沿 Y 偏移 offset，忽略端面限制。
- 反求最多 3 列、2 排、3 层，主视从左往右给高度，俯视从后往前给占地，左视从后往前给高度，可省略左视。只比较轮廓，不推定唯一解。一般工程零件超出方格条件时请回到实体建模流程。

## 练习和错题

每份实体课件都内置补视图、断面匹配与自动组卷。优先用 `questions` 教图纸特有的推理，配上可验证的 `cut` 和 `slice`。不要重复编长宽高题。答错可从课堂工具的错题本按原条件复习。学生主动交回 `cad-progress/1` 记录时，按错题原因讲解，提醒可能包含课件名称与个人进度。

## 装配与钣金

- 多实体 STEP 直接用 `--step`。按独立实体拆分，尽量保留名称，缺失时按序号命名。装配规格见 [轴套装配](../assets/examples/sleeve_assembly.json)。2 到 36 个部件，每件用 `name`、局部 `features`、可选 `origin`、`rotation`（度，XYZ）和 `explode`（装配空间的位移向量，毫米）。先放基准件。按部件顺序加导读，after 从 1 开始。静态干涉需回查图纸，允许面接触。没有爆炸位移时会按部件相对位置推算，顺序不代表无碰撞装配路径。
- 等厚等宽的平行折弯见 [U 形折弯槽](../assets/examples/u_channel.json)。`width` 沿 Y，截面路径从 X 正向起步，正角向 Z 正向弯折。`straights` 为相邻切点间净直段，起末段量至端边。1 到 6 道 `bends`，每道给 `radius` 内半径和 `angle` 转角，角度绝对值不超过 180°。导读第 1 步为平板，随后每步完成一道折弯。
- `k_factor` 为中性层距内表面与板厚之比。缺失时只可做明确注明假设的教学展开。展开 DXF 中 OUTLINE 为外轮廓，BEND_UP 和 BEND_DOWN 为正负折弯中心，TANGENT 为切点界线。先核对成形件与原图，不把外包长度当直段。复杂切口、斜折线等需单独说明。

## CAD 跟画

对于房间密集的建筑，先在「平立面图 → 放大平面图」对照房间和门窗。缩略图会省略互相遮挡的房名。点加减按钮可放大或缩小，点百分比回到整图。与原图对照时应区分主体进深和包含外挑阳台的总进深。

在单课件的 `--spec`、`--step` 或 `--plate` 命令后加 `--cad-steps` 可直接生成分步包。`--demo` 含多个模型，需在离线课件里选定模型再下载。网页的「输入练习」适合没有安装 CAD 的学生。

1. 从相应视图文件夹的 `0000-start.dxf` 开始。中国机械图按技能中的图层表跟画。若导出模板仍使用英文层名，将 `VISIBLE`、`HIDDEN`、`CENTER` 分别映射到 `01-粗实线`、`04-细虚线`、`05-中心线`。同步核对起始模板、各步 DXF 和 `instructions.txt` 中的层名，保留 HIDDEN、CENTER 等线型名。线型、颜色和线宽选随层（ByLayer）。按毫米输入世界坐标系的绝对坐标，默认角度设置，关闭动态输入，使用英文半角逗号。
2. 从该视图的 `instructions.txt` 读出第一笔，告诉学生选哪个图层、敲什么命令、坐标如何输入、哪一步需要空回车。直线每笔单独结束，圆输入直径，圆弧依次按圆心、起点、逆时针包含角。画完第一笔用 `0001.dxf` 核对。不同视图各自从空白模板开始。
3. 图中轮廓来自实体投影，中心线可选。分步图是轮廓训练，不带完整原图标注。区分模拟输入、DXF 回读与真实 CAD 软件回放，只说明实际执行的验证。
