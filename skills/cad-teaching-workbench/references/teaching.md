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
