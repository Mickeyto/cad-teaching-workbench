"""验证教具生成器从二维图到有向网格、消隐投影及 STEP 的一致性。"""

import argparse
import json
import math
import os
import re
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

import ezdxf
from build123d import Box, Compound, Pos, import_step

ENGINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ENGINE / "skills/cad-teaching-workbench/scripts"))
import workbench as wb  # noqa: E402

sys.path.insert(0, str(ENGINE / "tools"))
from release import package  # noqa: E402


class TeachingWorkbenchTest(unittest.TestCase):
    """以真实实体和文件验证教学用的几何、可移植性与输入限制。"""

    def test_from_dxf_plate_to_interactive_and_step(self):
        """保留毫米单位、通孔和面积，检查导出的 STEP 可再次生成投影。"""
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            dxf = folder / "孔板.dxf"
            doc = ezdxf.new("R2010", units=4)
            doc.modelspace().add_lwpolyline([(0, 0), (80, 0), (80, 50), (0, 50)], close=True)
            doc.modelspace().add_circle((56, 16), radius=9)
            doc.saveas(dxf)
            args = argparse.Namespace(
                out=folder,
                inspect=None,
                spec=None,
                plate=dxf,
                thickness=7,
                length=None,
                threshold=210,
                filled=False,
                source=None,
            )
            wb.generate(args)
            body = import_step(str(folder / "model.step"))
            self.assertEqual(len(body.solids()), 1)
            self.assertTrue(body.is_valid)
            self.assertAlmostEqual(body.volume, 7 * (80 * 50 - 81 * math.pi), places=4)
            meta = wb.teaching_model(body, "孔板")
            self.assertEqual(meta["lo"], [-40, -25, 0])
            self.assertEqual(meta["hi"], [40, 25, 7])
            self.assertEqual(len(meta["views"]["front"]["hidden"]), 2)
            self.assertIn([16, -9, 9, 0, 360], meta["views"]["top"]["visible"])
            html = (folder / "workbench.html").read_text(encoding="utf8")
            contents = json.loads(
                re.search(r'<script id="data" type="application/json">(.*?)</script>', html)[1]
            )
            self.assertTrue(contents[0]["pages"][0].startswith("data:image/png;base64,"))
            self.assertEqual(json.loads((folder / "part.json").read_text()), contents[0]["spec"])
            self.assertNotIn(str(folder), html)
            self.assertNotRegex(html, r"<(?:script|link)\b[^>]*(?:src|href)=")

    def test_off_center_projection_and_untrusted_notes(self):
        """第三角选右视图，原图文字不能在导出课件中形成可执行标签。"""
        note = "</script><script>alert('图纸')</script>"
        model, body = wb.from_spec(
            {
                "name": note,
                "teaching_notes": [note],
                "projection": "third",
                "features": [{"type": "box", "size": [11, 23, 17], "center": [9, 4, 6]}],
            }
        )
        self.assertEqual(set(model["views"]), {"front", "top", "right"})
        self.assertEqual(model["lo"], [3.5, -7.5, -2.5])
        self.assertTrue(model["third"])
        html = wb.offline_html([model])
        self.assertNotIn(note, html)
        payload = re.search(r'<script id="data" type="application/json">(.*?)</script>', html)[1]
        self.assertEqual(json.loads(payload)[0]["notes"], [note])
        self.assertAlmostEqual(body.volume, 11 * 23 * 17)

    def test_demo_mesh_has_outward_normals_and_through_holes(self):
        """校验网格有向体积与实体一致，轴孔、沉孔和四个安装孔都能在对应投影中找到。"""
        import numpy as np

        model, body = wb.from_spec(json.loads((wb.ASSETS / "bearing.json").read_text()))
        tri = np.array(model["vertices"])[model["faces"]]
        volume = (np.cross(tri[:, 0], tri[:, 1]) * tri[:, 2]).sum() / 6
        self.assertAlmostEqual(volume / body.volume, 1, delta=0.0005)
        self.assertEqual(sum(len(e) == 5 and e[2] == 6 for e in model["views"]["top"]["visible"]), 4)
        for radius in (15, 20, 28):
            self.assertIn([0, 52, radius, 0, 360], model["views"]["front"]["visible"])

    def test_multiple_solids_are_not_silently_dropped(self):
        """分离实体不能被当作一个有内部空腔的封闭零件。"""
        pair = Compound(children=[Box(8, 8, 8), Pos(42, 0, 0) * Box(6, 6, 6)])
        with self.assertRaisesRegex(ValueError, "单零件"):
            wb.teaching_model(pair, "分离件")

    def test_box_culvert_has_two_channels_and_shared_wall(self):
        """横断面应有两孔三墙，孔顶保留三角形加厚部位。"""
        model, body = wb.from_spec(wb.read_spec(wb.ASSETS / "examples/box_culvert.json"))
        for x in (-2200, 0, 2200):
            self.assertTrue(body.is_inside((x, 0, 1000)))
        for x in (-1100, 1100):
            for y in (-1599, 0, 1599):
                self.assertFalse(body.is_inside((x, y, 1000)))
        self.assertTrue(body.is_inside((125, 0, 1750)))
        self.assertFalse(body.is_inside((300, 0, 1750)))
        self.assertEqual(model["questions"][0]["cut"], ["z", 1000])

    def test_reducer_bore_and_outer_wall_change_together(self):
        """在两端直管及过渡段中点分别验证内孔、管壁和外部空气。"""
        _, body = wb.from_spec(wb.read_spec(wb.ASSETS / "examples/reducer.json"))
        for x, inner in [(20, 55), (100, 42.5), (180, 30)]:
            self.assertFalse(body.is_inside((x, 0, inner - 1)))
            self.assertTrue(body.is_inside((x, 0, inner + 1)))
            self.assertFalse(body.is_inside((x, 0, inner + 6)))

    def test_mortise_keeps_wood_behind_the_pocket(self):
        """槽底距背面 30，切削块伸出的 1 毫米不能计入槽深。"""
        _, body = wb.from_spec(wb.read_spec(wb.ASSETS / "examples/mortise.json"))
        self.assertFalse(body.is_inside((0, 9, 160)))
        self.assertTrue(body.is_inside((0, 11, 160)))
        self.assertAlmostEqual(body.volume, 80 * 80 * 240 - 24 * 60 * 50)

    def test_stairwell_balcony_and_floor_elevations(self):
        """从楼板、平台、踏步和栏板内部各取实点，避免平面图看似正确但实际被楼板填平。"""
        data = wb.read_spec(wb.ASSETS / "examples/landing.json")
        result, body = wb.from_spec(data)
        self.assertEqual(result["lo"], [-100, -1300, -2000])
        self.assertEqual(result["hi"], [4900, 4500, 2800])
        self.assertEqual(result["steps"][-1]["after"], "details")
        self.assertIn(4, result["tags"])
        solid = body.solids()[0]
        for point in [
            (900, 2200, -100),
            (1800, 1690, -170),
            (1850, 3600, -910),
            (2400, 700, -1850),
            (1400, -600, -25),
            (1500, -1220, 970),
        ]:
            self.assertTrue(solid.is_inside(point), point)
        for point in [
            (1800, 1690, -100),
            (1800, 3600, -880),
            (2400, 700, -1790),
            (1400, -600, -10),
            (1500, -1220, 990),
        ]:
            self.assertFalse(solid.is_inside(point), point)
        with self.assertRaisesRegex(ValueError, "slab_openings"):
            wb.from_spec({**data, "slab_openings": data["slab_openings"] * 2})
        with self.assertRaisesRegex(ValueError, "extras"):
            wb.from_spec(
                {**data, "extras": [{"type": "box", "size": [100, 100, 100], "center": [0, 0, -500]}]}
            )

    def test_extra_examples_use_valid_stages_and_materials(self):
        """检查回转轮廓、横向孔、盲孔钻尖和两跑踏步均由与投影同源的实体组成。"""
        for filename in sorted((wb.ASSETS / "examples").glob("*.json")):
            if filename.stem == "landing":
                continue
            with self.subTest(lesson=filename.stem):
                data = wb.read_spec(filename)
                model, shape = wb.from_spec(data)
                self.assertTrue(shape.is_valid)
                expected = len(data["components"]) if data.get("kind") == "assembly" else 1
                self.assertEqual(len(shape.solids()), expected)
                self.assertEqual(len(model["steps"]), len(data["guide"]))
                self.assertEqual(len(model["tags"]), len(model["faces"]))
                self.assertEqual(set(model["views"]), {"front", "top", "left"})
                self.assertTrue(model["questions"])
                if filename.stem == "stepped_shaft":
                    self.assertAlmostEqual(
                        shape.volume, math.pi * (24 * 10**2 + 44 * 17**2 + 32 * 12**2 - 100 * 4**2), places=4
                    )
                if filename.stem == "pocket_block":
                    self.assertTrue(shape.solids()[0].is_inside((37, 0, 8)))
                    self.assertFalse(shape.solids()[0].is_inside((-37, 0, 8)))
                    self.assertFalse(shape.solids()[0].is_inside((37, 0, 15)))

    def test_floor_has_real_air_gaps_and_level_dependent_sections(self):
        """按独立墙长、门宽和窗台位置测量净体积、开口和剖面面积。"""
        data = wb.read_spec(wb.ASSETS / "house.json")
        result, body = wb.from_spec(data)
        self.assertEqual(result["lo"], [-100, -100, -120])
        self.assertEqual(result["hi"], [7700, 5500, 2800])
        self.assertEqual(len(result["plan"]["rooms"]), 3)
        self.assertEqual(len(result["plan"]["openings"]), 7)
        self.assertEqual(
            [item["after"] for item in result["steps"]], ["slab", "exterior", "inside", "doors", "windows"]
        )
        self.assertEqual(set(result["tags"]), set(range(5)))
        shell = 7800 * 5600 - 7400 * 5200
        walls = shell + (5200 + 3240) * 120
        doors = 1000 * 200 + (800 + 900) * 120
        windows = (1500 + 1800 + 1800) * 200
        kitchen = 900 * 200
        solid = body.solids()[0]
        self.assertAlmostEqual(
            body.volume,
            7800 * 5600 * 120 + walls * 2800 - doors * 2100 - windows * 1500 - kitchen * 900,
            places=3,
        )
        for z, area in [
            (-40, 7800 * 5600),
            (500, walls - doors),
            (1000, walls - doors - windows),
            (1200, walls - doors - windows - kitchen),
            (2200, walls - windows),
            (2600, walls),
        ]:
            section = body & (Pos(3800, 2700, z) * Box(8200, 6400, 1))
            self.assertAlmostEqual(section.volume, area, places=3)
        self.assertFalse(solid.is_inside((1000, 0, 100)))
        self.assertTrue(solid.is_inside((3000, 0, 100)))
        self.assertFalse(solid.is_inside((3000, 0, 1100)))
        self.assertTrue(solid.is_inside((3000, 0, 2500)))
        self.assertTrue(result["plan"]["materials"])

    def test_floor_fill_follows_connected_edges(self):
        """剖切面的凹墙轮廓即使储存次序错开，也不应出现斜穿房间的填充。"""
        from build123d import Polygon, Wire
        from OCP.BRep import BRep_Builder
        from OCP.TopoDS import TopoDS_Wire
        from orthography import _loop

        shape = Polygon((0, 0), (900, 0), (900, 300), (300, 300), (300, 1200), (0, 1200), align=None)
        edges = shape.wire().edges()
        builder, raw = BRep_Builder(), TopoDS_Wire()
        builder.MakeWire(raw)
        for i in [1, 4, 3, 5, 0, 2]:
            builder.Add(raw, edges[i].wrapped)
        wire = Wire(raw)
        self.assertTrue(wire.is_closed and wire.is_valid)
        ring = _loop(wire)
        self.assertEqual(len(ring), 6)
        twice_area = 0
        for (x, y), (u, v) in zip(ring, ring[1:] + ring[:1]):
            self.assertTrue(x == u or y == v)
            twice_area += x * v - y * u
        self.assertAlmostEqual(abs(twice_area) / 2, shape.area)

    def test_floor_rejects_contradictory_openings_and_unclosed_exterior(self):
        """墙外、重叠、超高、无闭环均不能静默补成矩形或丢失门窗。"""
        from dwellings import build_floor

        base = {
            "kind": "floor_plan",
            "name": "房间",
            "axes": {"x": [4200], "y": [3000]},
            "exterior_wall": {"thickness": 200},
        }
        door = {"type": "door", "at": [1500, 0], "width": 1000}
        for openings, reason in [
            ([door, door], "重叠"),
            ([{**door, "at": [1500, 800]}], "墙上"),
            ([{**door, "height": 3000}], "超过墙高"),
        ]:
            with self.assertRaisesRegex(ValueError, reason):
                build_floor({**base, "openings": openings})
        with self.assertRaisesRegex(ValueError, "闭环"):
            build_floor({"name": "单墙", "walls": [{"from": [0, 0], "to": [2000, 0], "type": "exterior"}]})
        defaults = build_floor({**base, "openings": [door]})
        self.assertTrue(any("2800" in s for s in defaults.notes))
        self.assertTrue(any("2100" in s for s in defaults.notes))

    def test_diagonal_room_retains_the_polygon_not_the_bounding_box(self):
        """斜向墙以中心线旋转，不产生包围盒多出来的一角楼板。"""
        data = {
            "kind": "floor_plan",
            "name": "斜墙实验",
            "outline": [[-100, -100], [4200, -100], [4200, 2000], [2000, 4200], [-100, 4200]],
            "walls": [{"from": [2000, 4000], "to": [4000, 2000], "thickness": 160}],
            "openings": [{"at": [3000, 3000], "type": "window", "width": 800, "height": 1200, "sill": 900}],
        }
        model, body = wb.from_spec(data)
        solid = body.solids()[0]
        self.assertTrue(solid.is_inside((3000, 3000, 300)))
        self.assertFalse(solid.is_inside((3000, 3000, 1300)))
        self.assertFalse(solid.is_inside((3900, 3900, -50)))
        self.assertEqual(set(model["tags"]), {0, 1, 2})

    def test_mechanical_steps_link_to_walls_and_preserve_inner_diameters(self):
        """首步、凸台、中心孔和安装孔均有独立标签，孔壁可以映射回正确原图教学点。"""
        import numpy as np

        data = wb.read_spec(wb.ASSETS / "disc.json")
        model, _ = wb.from_spec(data)
        self.assertEqual([s["after"] for s in model["steps"]], [1, 2, 3, 4])
        self.assertEqual(set(model["tags"]), {0, 1, 2, 3})
        for i, step in enumerate(model["steps"]):
            shape = step.get("mesh", model)
            self.assertEqual(len(shape["tags"]), len(shape["faces"]))
            self.assertEqual(set(shape["tags"]), set(range(i + 1)))
        vertices = np.array(model["vertices"])[model["faces"]]
        central = vertices[np.asarray(model["tags"]) == 2]
        self.assertTrue(np.allclose(np.linalg.norm(central[..., :2], axis=2), 14, atol=1e-4))
        self.assertEqual([float(np.min(central[..., 2])), float(np.max(central[..., 2]))], [0, 36])
        with self.assertRaisesRegex(ValueError, "图片"):
            wb.offline_html([model])

    def test_guide_errors_fail_before_issuing_a_misleading_lesson(self):
        """原图范围、答案和剖位须可验证，位于实体外面的孔不能算成功。"""
        box = {"type": "box", "size": [40, 60, 80], "center": [0, 0, 40]}
        base = {"name": "量块", "features": [box]}
        for guide in (
            {"pin": [-1, 20]},
            {"frame": [10, 10, 90, 90], "pin": [2, 3]},
            {"cut": ["z", 80]},
            {"after": 2},
        ):
            with self.assertRaises(ValueError):
                wb.from_spec({**base, "guide": [guide]})
        with self.assertRaisesRegex(ValueError, "answer"):
            wb.from_spec(
                {**base, "questions": [{"ask": "题目", "options": ["甲", "乙"], "answer": 3, "why": "说明"}]}
            )
        question = {"ask": "题目", "options": ["甲", "乙"], "answer": 1, "why": "说明"}
        for controls in ({"cut": ["z", -1]}, {"slice": True}, {"cut": ["x", 0], "slice": "false"}):
            with self.assertRaises(ValueError):
                wb.from_spec({**base, "questions": [{**question, **controls}]})
        lesson, _ = wb.from_spec({**base, "questions": [{**question, "cut": ["z", 20], "slice": True}]})
        self.assertTrue(lesson["questions"][0]["slice"])
        with self.assertRaisesRegex(ValueError, "未切到材料"):
            wb.from_spec(
                {
                    "name": "孔位复核",
                    "features": [
                        box,
                        {"type": "hole", "axis": "z", "diameter": 2, "positions": [[52, 0]], "through": True},
                    ],
                }
            )

    def test_each_declared_hole_has_a_matching_wall_even_in_grouped_steps(self):
        """特征组中一个孔成功不能掩盖另一个孔打空、重复或切削范围错误。"""
        box = {"type": "box", "size": [40, 50, 60], "center": [0, 0, 30]}
        for positions, reason in (([[0, 0], [30, 0]], "第 2 孔"), ([[0, 0], [0, 0]], "重复孔位")):
            hole = {"type": "hole", "diameter": 5, "positions": positions, "axis": "z"}
            with self.assertRaisesRegex(ValueError, reason):
                wb.from_spec({"name": "孔组", "features": [box, hole], "guide": [{"after": 2}]})
        holes = [
            {"type": "hole", "diameter": 5, "positions": [[0, 0]], "axis": "z", "span": span}
            for span in ([0, 30], [70, 80])
        ]
        with self.assertRaisesRegex(ValueError, "第 3 个特征"):
            wb.from_spec({"name": "分段孔", "features": [box, *holes], "guide": [{"after": 3}]})
        holes[-1]["span"] = [30, 60]
        _, body = wb.from_spec({"name": "分段孔", "features": [box, *holes], "guide": [{"after": 3}]})
        self.assertAlmostEqual(body.volume, (40 * 50 - math.pi * 2.5**2) * 60, places=4)

    def test_choose_pdf_page_and_read_annotation_without_embedding_other_sheets(self):
        """能越过默认预览上限只取第七页，细部不改变整页坐标和附件顺序。"""
        import pypdfium2 as pdfium
        from PIL import Image

        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            multi = folder / "各层图.pdf"
            with pdfium.PdfDocument.new() as pdf, pdfium.PdfDocument(str(wb.ASSETS / "studio.pdf")) as plan:
                for _ in range(6):
                    pdf.new_page(320, 480).close()
                pdf.import_pages(plan)
                pdf.save(str(multi))
            report = wb.inspect_drawing(multi, folder, 7, [5, 75, 42, 97])
            self.assertEqual(len(report["images"]), 1)
            self.assertEqual(report["pages"][0]["pdf_page"], "7")
            self.assertEqual(report["pages"][0]["page"], 1)
            self.assertNotIn(report["detail"]["image"], report["images"])
            with Image.open(report["detail"]["image"]) as patch:
                self.assertEqual(list(patch.size), report["detail"]["size"])
                self.assertEqual(patch.width, 2048)
                self.assertLess(patch.convert("L").getextrema()[0], 16)
            self.assertEqual(len(wb.source_pages(Path(report["images"][0]))), 1)
            with self.assertRaisesRegex(ValueError, "页"):
                wb.inspect_drawing(multi, folder, 8)
            with self.assertRaisesRegex(ValueError, "百分数"):
                wb.inspect_drawing(wb.ASSETS / "slot.png", folder, detail=[90, 0, 10, 40])
            image = wb.inspect_drawing(wb.ASSETS / "slot.png", folder, detail=[30, 13, 76, 62])
            self.assertTrue(Path(image["detail"]["image"]).is_file())

    def test_skill_package_is_independent_of_website_and_node(self):
        """隔离工作目录、PATH 和模块搜索路径，只从发布包运行两类完整的制图任务。"""
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            with zipfile.ZipFile(package(folder)) as archive:
                self.assertIsNone(archive.testzip())
                self.assertFalse(any("node_modules" in n or "__pycache__" in n for n in archive.namelist()))
                archive.extractall(folder)
            skill = folder / "cad-teaching-workbench"
            for path in ("SKILL.md", "agents/openai.yaml"):
                self.assertEqual((skill / path).read_bytes(), (wb.SKILL / path).read_bytes())
            self.assertEqual(
                sorted(p.name for p in (skill / "assets/examples").glob("*.json")),
                sorted(p.name for p in (wb.ASSETS / "examples").glob("*.json")),
            )
            env = {**os.environ, "PATH": str(folder), "PYTHONPATH": "", "PYTHONDONTWRITEBYTECODE": "1"}
            for name, sheet in wb.LESSON_SHEETS.items():
                source = skill / "assets" / sheet
                out = folder / name
                result = subprocess.run(
                    [
                        sys.executable,
                        skill / "scripts/workbench.py",
                        "--spec",
                        source.with_suffix(".json"),
                        "--source",
                        source,
                        "--out",
                        out,
                    ],
                    cwd=folder,
                    check=False,
                    env=env,
                    text=True,
                    capture_output=True,
                    timeout=150,
                )
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertTrue(import_step(str(out / "model.step")).is_valid)
                html = (out / "workbench.html").read_text(encoding="utf-8")
                self.assertNotIn(str(ENGINE), html)
                self.assertNotIn(str(folder), html)
                self.assertNotRegex(html, r"<(?:script|link)\b[^>]*(?:src|href)=")
                (model,) = json.loads(
                    re.search(r'<script id="data" type="application/json">(.*?)</script>', html)[1]
                )
                self.assertTrue(model["pages"][0].startswith("data:image/png;base64,"))
                self.assertTrue(model["questions"])
                self.assertEqual("plan" in model, name in ("house", "studio"))
                self.assertFalse((out / "preview.png").exists())
                self.assertTrue(any(q.get("cut") for q in model["questions"]))


if __name__ == "__main__":
    unittest.main()
