"""Check the saved 'Order proof' handoff fixture: independent CAD import and program readback.
Set ORDER_CNC_FIXTURE when running VERIFY_IKE_ORDER_EMAIL.cjs to obtain its approved ZIP.
Run python VERIFY_ORDER_CNC.py order.zip with ezdxf, svgpathtools, numpy and scipy installed.
"""
import hashlib
import json
import math
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path
from xml.etree import ElementTree
import ezdxf
import numpy as np
from scipy.spatial import cKDTree
from svgpathtools import parse_path
from svgpathtools.parser import parse_transform
from svgpathtools.path import transform

def svg_samples(node, height):
    curves = transform(parse_path(node.attrib['d']), parse_transform(node.attrib['transform']))
    loops = []
    for loop in curves.continuous_subpaths():
        assert loop.isclosed()
        samples = []
        for segment in loop:
            n = max(2, math.ceil(segment.length() / .006))
            for t in np.linspace(0, 1, n):
                point = segment.point(t)
                samples.append((point.real, height - point.imag))
        loops.append(np.array(samples))
    return loops

def line_samples(vertices):
    segments = zip(vertices, np.roll(vertices, -1, axis=0))
    return np.concatenate([np.linspace(a, b, max(2, math.ceil(np.linalg.norm(a - b) / .006)))
                           for a, b in segments])

def check_artwork(folder, archive):
    doc = ezdxf.readfile(folder / 'artwork.dxf')
    assert doc.dxfversion == 'AC1015' and doc.units == 4
    audit = doc.audit()
    assert not audit.errors and not audit.fixes
    lines = list(doc.modelspace())
    assert lines and all(e.dxftype() == 'LWPOLYLINE' and e.closed and e.dxf.layer == 'ARTWORK' for e in lines)
    vertices = [np.array(e.get_points('xy')) for e in lines]
    svg = ElementTree.fromstring(archive.read('artwork.svg'))
    design = json.loads(archive.read('editable-design.json'))['design']
    stock = design['stock']
    assert svg.get('width') == f"{stock['widthMm']}mm" and svg.get('height') == f"{stock['heightMm']}mm"
    assert list(map(float,svg.get('viewBox').split())) == [0,0,stock['widthMm'],stock['heightMm']]
    curves = [loop for p in svg.iter('{http://www.w3.org/2000/svg}path') for loop in svg_samples(p,stock['heightMm'])]
    # This fixture uses separated letters with enclosed counters. Pair by physical
    # location. A mirror, an open letter or a missing hole changes the result.
    assert len(lines) == len(curves)
    def bounds(v):
        return np.concatenate((np.min(v,axis=0),np.max(v,axis=0)))
    remaining = list(curves)
    deviations = []
    for v in vertices:
        assert np.min(np.linalg.norm(v - np.roll(v, -1, axis=0), axis=1)) > 0
        i = min(range(len(remaining)),key=lambda j: np.linalg.norm(bounds(v)-bounds(remaining[j])))
        curve = remaining.pop(i)
        flat = line_samples(v)
        deviations.append(max(cKDTree(curve).query(flat)[0].max(), cKDTree(flat).query(curve)[0].max()))
    limit = json.loads(archive.read('manifest.json'))['dxfToleranceMm']
    assert limit == .02 and max(deviations) <= limit, deviations
    span=np.ptp(np.concatenate(vertices),axis=0)
    assert f'{span[0]:.3f} mm (X) by {span[1]:.3f} mm (Y)' in archive.read('README.txt').decode()
    return {'cadReader':'ezdxf '+ezdxf.__version__,'repairs':0,'contours':len(lines),
            'artworkSpanMm':span.tolist(),'maxSampledOutlineDifferenceMm':max(deviations),'curveToleranceMm':limit}

def check_program(folder, profile, expected, setup):
    source=(folder/profile['filename']).read_text().splitlines()
    metric=profile['units']=='mm'
    shopbot=profile['controller']=='shopbot'
    if shopbot:
        assert source[-1]=='END' and 'SA' in source
        assert f"IF %(25)={1 if metric else 0} THEN GOTO CW_UNITS_OK" in source
    else:
        assert ('G21' if metric else 'G20') in source and 'G90' in source and 'G54' in source and source[-1]=='M2'
    factor=1 if metric else 25.4
    position={}
    moves=[]
    for line in source:
        if shopbot:
            command,*words=line.split(',')
            if command not in ('JZ','J2','MZ','M2'): continue
            axes='Z' if command.endswith('Z') else 'XY'
            assert len(words)==len(axes)
            position.update({axis:float(v)*factor for axis,v in zip(axes,words)})
            kind='rapid' if command.startswith('J') else 'cut'
        else:
            command,*words=line.split()
            if command not in ('G0','G1'): continue
            for word in words:
                if word[0] in 'XYZ': position[word[0]]=float(word[1:])*factor
            kind='rapid' if command=='G0' else 'cut'
        moves.append((kind,position.copy()))
    first=moves.pop(0)
    assert first[0]=='rapid' and set(first[1])=={'Z'} and abs(first[1]['Z']-setup['clearanceMm'])<.00015
    assert len(moves)==len(expected)
    maximum=0
    for (kind,actual),wanted in zip(moves,expected):
        assert kind==wanted['kind']
        maximum=max(maximum,*(abs(actual[axis]-wanted[axis.lower()]) for axis in 'XYZ'))
    assert maximum<=.00015
    assert abs(moves[-1][1]['Z']-setup['clearanceMm'])<.00015
    assert abs(min(p['Z'] for _,p in moves)+setup['depthMm'])<.00015
    return {'profile':profile['id'],'moves':len(moves),'maxCoordinateDifferenceMm':maximum}

def main(filename):
    with zipfile.ZipFile(filename) as archive, tempfile.TemporaryDirectory() as tmp:
        folder=Path(tmp)
        manifest=json.loads(archive.read('manifest.json'))
        approved=json.loads(archive.read('editable-design.json'))
        assert approved['fingerprint']==manifest['designFingerprint']
        for f in manifest['files']:
            assert hashlib.sha256(archive.read(f['name'])).hexdigest()==f['sha256']
        for name in ['editable-design.json','artwork.dxf']:
            (folder/name).write_bytes(archive.read(name))
        geometry=check_artwork(folder,archive)
        helper=Path(__file__).with_name('VERIFY_ORDER_CNC_POSTS.cjs')
        setup=json.loads(subprocess.check_output(['node',str(helper),str(folder)],text=True))
        expected=json.loads((folder/'expected.json').read_text())
        programs=[check_program(folder,p,expected,setup) for p in setup['profiles']]
        assert len(programs)==6
        print(json.dumps({'geometry':geometry,'operation':setup['operation'],'toolpathToleranceMm':setup['toolpathToleranceMm'],
                          'programs':programs,'physicalMachineTested':False},indent=2))
if __name__=='__main__':
    main(sys.argv[1])
