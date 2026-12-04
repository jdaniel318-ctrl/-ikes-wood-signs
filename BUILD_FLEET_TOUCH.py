"""Keep standalone and offline copies of the shared control in sync at release preparation."""
import base64
import hashlib
import io
import json
import re
from zipfile import ZipFile

INLINE = re.compile(rb'(<script id="fleet-touch-inline">\n).*?(</script>)', re.S)
EXTERNAL = re.compile(rb'src="fleet_touch\.js\?v=[0-9a-f]+" integrity="sha384-[A-Za-z0-9+/=]+"')

def sync(files):
    source = files['fleet_touch.js']
    if b'</script' in source.lower():
        raise ValueError('Fleet touch cannot be embedded in offline documents')
    version = hashlib.sha256(source).hexdigest()[:12]
    integrity = base64.b64encode(hashlib.sha384(source).digest()).decode()
    tag = f'src="fleet_touch.js?v={version}" integrity="sha384-{integrity}"'.encode()

    def update(page):
        page = INLINE.sub(lambda match: match[1] + source + match[2], page)
        return EXTERNAL.sub(lambda _: tag, page)

    out = dict(files)
    for name, data in files.items():
        if name.endswith('.html'):
            out[name] = update(data)
    # Streetwise also ships an offline copy. Update just its copy of the same
    # control and preserve its existing address data, file metadata, and paths.
    name = 'Streetwise-' + json.loads(files['STREETWISE_PACKAGE.json'])['version'] + '-Standalone.zip'
    entry = 'Streetwise/index.html'
    with ZipFile(io.BytesIO(files[name])) as kit:
        page = kit.read(entry)
        updated = update(page)
        if page != updated:
            result = io.BytesIO()
            with ZipFile(result, 'w') as archive:
                for item in kit.infolist():
                    archive.writestr(item, updated if item.filename == entry else kit.read(item))
            out[name] = result.getvalue()
    return out
