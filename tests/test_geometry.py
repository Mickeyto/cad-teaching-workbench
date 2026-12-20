"""只发画法几何题时，题设与教学模型一致。"""
from pathlib import Path
import unittest
import sys
import tempfile
from argparse import Namespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "skills/cad-teaching-workbench/scripts"))
import workbench as wb


class TestGeometry(unittest.TestCase):
    def test_inverse(self):
        data = {"kind": "geometry", "name": "反求", "exercise": "inverse",
                "top": [[1,1,1], [1,1,0]], "front": [3,2,2], "left": [2,3]}
        model, body = wb.from_spec(data)
        self.assertIsNone(body)
        self.assertEqual(model["geometry"]["top"], data["top"])
        with self.assertRaisesRegex(ValueError, "无解"):
            wb.from_spec({**data, "left": [1,1]})

    def test_geometry_page(self):
        with tempfile.TemporaryDirectory() as d:
            out=Path(d)
            src=out/"exercise.json"
            src.write_text('{"kind":"geometry","name":"圆柱截面","exercise":"sectionCurve",'
                           '"radius":24,"height":86,"tilt":35,"offset":-10}', encoding="utf8")
            wb.generate(Namespace(out=out, inspect=None, spec=src, plate=None, source=None))
            self.assertFalse((out/"model.step").exists())
            self.assertIn('圆柱截面', (out/"workbench.html").read_text(encoding="utf8"))
            self.assertEqual(wb.read_spec(out/"geometry.json"), wb.read_spec(src))
            with self.assertRaisesRegex(ValueError, "端面"):
                wb.from_spec({**wb.read_spec(src), "tilt":80})
