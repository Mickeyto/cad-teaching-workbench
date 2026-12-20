"""验证装配与钣金的几何、干涉检查、STEP 和展开图。"""
import math
from pathlib import Path
import sys
import unittest
import tempfile

import ezdxf
from build123d import import_step

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "skills/cad-teaching-workbench/scripts"))
from assemblies import export_components, components_from_step
from sheet_metal import export_blank, metal_stages
from workbench import from_spec, read_spec, ASSETS


class FabricationTest(unittest.TestCase):
    def test_components(self):
        data = read_spec(ASSETS/"examples/sleeve_assembly.json")
        model, compound = from_spec(data)
        self.assertEqual(len(compound.solids()), 4)
        self.assertEqual(len(model["tags"]), len(model["faces"]))
        self.assertEqual(set(model["tags"]), set(range(4)))
        self.assertEqual(len(model["steps"]), 4)
        self.assertEqual(model["components"][-1]["verticesUntil"], len(model["vertices"]))
        self.assertAlmostEqual(compound.volume, sum(s["volume"] for s in model["components"]), places=4)
        self.assertFalse(compound.is_inside((11.5, 0, 25)))
        self.assertTrue(compound.is_inside((10, 0, 25)))
        self.assertTrue(compound.is_inside((13, 0, 25)))
        self.assertTrue(model["views"]["front"]["hidden"])
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)/"part.step"
            export_components(compound, path)
            shape=import_step(str(path))
            self.assertTrue(shape.is_valid)
            result = components_from_step(shape)
            self.assertEqual([s[0] for s in result], [p["name"] for p in data["components"]])
            for (_, solid, _), expected in zip(result,model["components"]):
                self.assertAlmostEqual(solid.volume, expected["volume"], places=4)

    def test_interference_and_contacts(self):
        a = {"name": "底板", "features": [{"type": "box", "size": [11, 18, 4]}]}
        b = {**a, "name": "盖板", "origin": [0, 0, 4], "rotation": [0, 0, 90]}
        data = {"kind": "assembly","name":"两块板","components":[a,b]}
        _, shape = from_spec(data)
        self.assertAlmostEqual(shape.volume, 11*18*8, places=4)
        b["origin"][2]=3
        with self.assertRaisesRegex(ValueError, "干涉"):
            from_spec(data)

    def test_bending(self):
        spec = read_spec(ASSETS/"examples/u_channel.json")
        model, part = from_spec(spec)
        blank = 114+4.8*math.pi
        self.assertAlmostEqual(model["sheet"]["length"],blank)
        self.assertEqual(set(model["tags"]), {0,1,2})
        self.assertAlmostEqual(part.volume, 54*2*(114+5*math.pi),places=5)
        self.assertEqual([round(b-a,5) for a,b in zip(model["lo"], model["hi"])],[31.,54.,76.])
        self.assertAlmostEqual(model["steps"][0]["mesh"]["hi"][0],blank)
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)/"展开.dxf"
            export_blank(model["sheet"],path)
            doc = ezdxf.readfile(path)
            self.assertEqual(doc.units,4)
            self.assertFalse(doc.audit().errors)
            lines=doc.modelspace().query('LINE[layer=="BEND_UP"]')
            self.assertEqual(len(lines),2)
            self.assertAlmostEqual(lines[0].dxf.start.x,25+math.pi*1.2)
            self.assertAlmostEqual(lines[1].dxf.start.x,blank-25-math.pi*1.2)

    def test_opposite_bends_and_limits(self):
        spec = read_spec(ASSETS/"examples/u_channel.json")
        spec["bends"][1]["angle"]=-90
        metal,stages = metal_stages(spec)
        self.assertAlmostEqual(stages[-1][-1].bounding_box().size.X, 60)
        self.assertEqual(len(stages),3)
        self.assertTrue(all(stage[-1].is_valid for stage in stages))
        with self.assertRaises(ValueError):
            metal_stages({**spec,"k_factor":1.4})
        with self.assertRaises(ValueError):
            metal_stages({**spec,"bends":[{"angle":0,"radius":4}]})
        with self.assertRaises(ValueError):
            metal_stages({**spec,"straights":[60,6,60],"bends":[{"angle":150,"radius":4},{"angle":120,"radius":4}]})
