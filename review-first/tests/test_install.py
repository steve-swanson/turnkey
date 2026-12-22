import tempfile
import unittest
from pathlib import Path
from install import generate, profiles, read, write, MODEL, NAME


class InstallerTest(unittest.TestCase):
    def test_generate_and_rediscover(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            device = dict(UUID="sample", Model=MODEL)
            write(root / 'default.sdProfile/manifest.json', dict(Device=device, Name="Default"))
            self.assertEqual(profiles(root), (device, None))
            target = root / 'dashboard.sdProfile'
            generate(target, device, '1.1.1.0')
            self.assertEqual(profiles(root), (device, target))
            profile = read(target / "manifest.json")
            self.assertEqual(profile["Name"], NAME)
            page = profile["Pages"]["Current"].upper()
            controllers = read(target / "Profiles" / page / "manifest.json")["Controllers"]
            for ctrl, size in zip(controllers, (36, 6)):
                self.assertEqual(len(ctrl["Actions"]), size)
                for index in range(size):
                    key = ctrl["Actions"][f"{index % 9},{index // 9}"]
                    self.assertEqual(key["Settings"]["index"], index)
            write(root / "other.sdProfile/manifest.json", dict(Device=dict(UUID="second", Model=MODEL)))
            with self.assertRaises(SystemExit):
                profiles(root)
            self.assertEqual(profiles(root, "second")[1], None)
            self.assertEqual(profiles(root, "sample")[1], target)
