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
