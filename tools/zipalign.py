"""Re-packs an APK: adds classes.dex and aligns every stored (uncompressed) entry to 4 bytes (like zipalign -p 4)."""
import sys, zipfile
src, dex, dst = sys.argv[1:4]
zin = zipfile.ZipFile(src)
entries = [(i, zin.read(i.filename)) for i in zin.infolist()]
entries.append((zipfile.ZipInfo('classes.dex', date_time=(2026, 1, 1, 0, 0, 0)), open(dex, 'rb').read()))
with zipfile.ZipFile(dst, 'w') as zout:
    for info, data in entries:
        n = zipfile.ZipInfo(info.filename, date_time=info.date_time if info.date_time[0] >= 1980 else (2026, 1, 1, 0, 0, 0))
        stored = info.filename == 'resources.arsc' or info.compress_type == zipfile.ZIP_STORED or info.filename.endswith(('.png',))
        n.compress_type = zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED
        n.external_attr = info.external_attr
        if stored:
            off = zout.fp.tell() + 30 + len(n.filename.encode())
            pad = (4 - off % 4) % 4
            n.extra = b'\x00' * pad
        zout.writestr(n, data)
print('aligned', dst)
