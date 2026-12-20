"""独立回读离线生成的 CAD 跟画包。"""
from argparse import Namespace
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile

import ezdxf

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "skills/cad-teaching-workbench/scripts"))
from workbench import generate, ASSETS


class TestCadDownloads(unittest.TestCase):
    def test_stage_drawings(self):
        with tempfile.TemporaryDirectory() as d:
            out=Path(d)
            generate(Namespace(out=out,spec=ASSETS/"disc.json",source=[ASSETS/"disc.png"],plate=None,inspect=None,cad_steps=True))
            with zipfile.ZipFile(out/"cad-steps.zip") as archive:
                self.assertIsNone(archive.testzip())
                guide=json.loads(archive.read("steps.json"))
                self.assertEqual(guide["units"],"mm")
                self.assertGreater(len(guide["views"]["front"]),7)
                self.assertIn("three-views.dxf", archive.namelist())
                for name in archive.namelist():
                    if not name.endswith(".dxf"):
                        continue
                    doc=ezdxf.read(io.StringIO(archive.read(name).decode("ascii"),newline=None))
                    self.assertEqual(doc.units,4)
                    report=doc.audit()
                    self.assertFalse(report.errors)
                    self.assertFalse(report.fixes)
                    if "/" not in name:
                        continue
                    view,path=name.split("/")
                    count=int(path[:4])
                    self.assertEqual(count,len(doc.modelspace()))
                    for operation,entity in zip(guide["views"][view],doc.modelspace()):
                        item=operation["entity"]
                        self.assertEqual(entity.dxf.layer,item["style"].upper())
                        self.assertEqual(entity.dxftype(),item["type"].upper())
                        if item["type"]=="line":
                            self.assertAlmostEqual(entity.dxf.start.x,item["a"][0],places=5)
                            self.assertAlmostEqual(entity.dxf.end.y,item["b"][1],places=5)
                        else:
                            self.assertAlmostEqual(entity.dxf.radius,item["radius"],places=5)
                            self.assertAlmostEqual(entity.dxf.center.x,item["center"][0],places=5)
