"""Prove the fleet workstations, service entrances and offline deliveries share one source."""
import base64
import hashlib
import io
import json
import re
import unittest
from pathlib import Path
from zipfile import ZipFile
from BUILD_FLEET_TOUCH import INLINE, sync

ROOT = Path(__file__).resolve().parent
STANDALONE = (
    'owner.html', 'owners.html', 'harbor.html', 'carvewright.html', 'carve-studio.html',
    'carvewright_capture.html', 'countercraft.html', 'brightwake.html', 'fleetguard.html',
    'fleet-payments.html', 'launch-billing.html', 'grounds-value.html',
)
OFFLINE = ('streetwise.html', 'fleet-arcade-guest.html')

class SharedContact(unittest.TestCase):
    def test_a_single_source_edit_reaches_each_delivery(self):
        manifest = (ROOT / 'STREETWISE_PACKAGE.json').read_bytes()
        kit = 'Streetwise-' + json.loads(manifest)['version'] + '-Standalone.zip'
        names = (*STANDALONE, *OFFLINE, 'STREETWISE_PACKAGE.json', 'fleet_touch.js', kit)
        originals = {name: (ROOT/name).read_bytes() for name in names}
        self.assertEqual(sync(originals), originals)
        changed = originals['fleet_touch.js'] + b'\n/* release propagation fixture */\n'
        updated = sync({**originals, 'fleet_touch.js': changed})
        checksum = base64.b64encode(hashlib.sha384(changed).digest())
        for name in STANDALONE:
            self.assertEqual(updated[name].count(checksum), 1, name)
        for name in OFFLINE:
            self.assertIn(changed, INLINE.search(updated[name])[0], name)
        with ZipFile(io.BytesIO(updated[kit])) as archive:
            self.assertIn(changed, archive.read('Streetwise/index.html'))
        self.assertEqual(sync(updated), updated)

    def test_on_demand_catalog_matches_the_release(self):
        manifest = json.loads((ROOT/'DEPLOYMENT_MANIFEST.json').read_bytes())
        for name, item in manifest['lazy_program_assets'].items():
            contents = (ROOT/name).read_bytes()
            self.assertEqual(item['bytes'], len(contents), name)
            self.assertEqual(item['sha256'], hashlib.sha256(contents).hexdigest(), name)

    def test_shared_shell_and_player_boundaries(self):
        index = (ROOT/'index.html').read_text()
        paths = re.search(r'const snapshotPaths=\[(.*?)\];', index)[1]
        self.assertIn("'fleet_touch.js'", paths)
        scripts = re.search(r'for\(const path of \[(.*?)\]\)\{\s*await new Promise', index)[1]
        self.assertLess(scripts.index("'fleet_touch.js'"), scripts.index("'app.js'"))
        manifest = json.loads((ROOT/'DEPLOYMENT_MANIFEST.json').read_bytes())
        source = (ROOT/'fleet_touch.js').read_bytes()
        self.assertEqual(manifest['runtime_integrity']['files']['fleet_touch.js'], hashlib.sha256(source).hexdigest())
        self.assertIn('BlackFlagTouch?.install(frame.contentWindow)', index)
        for name in ('fun_program.js','fg-room.js','captain.js','fleet-arcade-guest.html'):
            self.assertIn('BlackFlagTouch?.playerDocument(', (ROOT/name).read_text(), name)
        lesson = json.loads((ROOT/'FLEET_LEARNING_REGISTRY.json').read_bytes())
        self.assertTrue(any(row.get('sharedImplementation') == 'fleet_touch.js' for row in lesson['learnings']))

if __name__ == '__main__':
    unittest.main()
