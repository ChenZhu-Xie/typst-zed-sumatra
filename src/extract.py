"""Read Poppler XHTML word boxes, preserving Unicode source-independent coordinates."""
import json, subprocess, sys, xml.etree.ElementTree as ET
data = subprocess.check_output([sys.argv[1], '-bbox-layout', sys.argv[2], '-'])
pages = []
for page in ET.fromstring(data).iter():
    if page.tag.split('}')[-1] != 'page':
        continue
    words = []
    for item in page.iter():
        if item.tag.split('}')[-1] == 'word':
            box = [float(item.attrib[k]) for k in ('xMin','yMin','xMax','yMax')]
            if box[2] > box[0] and box[3] > box[1]:
                words.append(dict(box=box, text=''.join(item.itertext())))
    pages.append(dict(width=float(page.attrib['width']), height=float(page.attrib['height']), words=words))
print(json.dumps(pages, ensure_ascii=True))
