"""从图上原始读数一直查到 CAD 内核的尺寸实验。"""
import sys
from copy import deepcopy
from pathlib import Path
import unittest

import ezdxf

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'skills/cad-teaching-workbench/scripts'))
from checks import cad_dimension, experiments, inspect_dimensions
from workbench import ASSETS, read_spec, from_spec


class TestChecks(unittest.TestCase):
    def test_dimensions(self):
        data = read_spec(ASSETS / 'slot.json')
        original = deepcopy(data)
        model, part = from_spec(data)
        self.assertEqual(data, original)
        self.assertEqual(len(model['circles']), 8)
        self.assertEqual([row['status'] for row in model['dimensions']], ['ok'] * 5)
        self.assertEqual(len(model['variants']), 4)
        small, big, narrow, wide = [v['model'] for v in model['variants']]
        self.assertGreater(small['volume'], part.volume)
        self.assertLess(big['volume'], part.volume)
        self.assertEqual(small['circles'][0]['radius'], 3)
        self.assertNotEqual(narrow['views']['front'], wide['views']['front'])
        self.assertAlmostEqual(narrow['volume'] - wide['volume'], 28 * 54 * 12, places=4)
        self.assertNotIn('dimensions', small)
        self.assertNotIn('variants', small)

    def test_reading(self):
        data = {'dimension_checks': [
            {'name': '未辨清', 'source': 'unclear', 'target': 'size.x'},
            {'name': '尺寸链错', 'value': 10, 'chain': [5, 4], 'target': 'size.y'},
            {'name': '不等高', 'value': 12, 'target': 'size.z'},
        ]}
        model = {'lo': [-1, -2, -3], 'hi': [9, 8, 7]}
        self.assertEqual([r['status'] for r in inspect_dimensions(model, data)], ['review', 'conflict', 'conflict'])
        for target in ['questions.0.answer', 'features.-1.size.0', 'features.9.name', 'name']:
            with self.assertRaises(ValueError):
                list(experiments({'experiments': [{'targets': [target], 'name': '测试', 'values': [20]}]}))

    def test_dimension_text(self):
        paper = ezdxf.new().modelspace()
        dim = paper.add_linear_dim(base=(0, 5), p1=(0, 0), p2=(20, 0)).dimension
        for override, status in [('<>', 'automatic'), ('15', 'different'), ('20 +0.1', 'review'), ('%%c20', 'review')]:
            dim.dxf.text = override
            item = cad_dimension(dim)
            self.assertEqual(item['measured'], 20)
            self.assertEqual(item['status'], status)
