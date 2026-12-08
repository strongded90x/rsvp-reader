"""Собирает APK 1.3.3 из 1.3.2: новый JS-бандл, версия в app.config и в бинарном манифесте.
Подпись снимается (APK Signing Block не переносится), подписывать после zipalign."""
import json
import struct
import sys
import zipfile

src, dst, bundle, old_ver, new_ver, old_code, new_code = sys.argv[1:8]
old_code, new_code = int(old_code), int(new_code)
VERSION_CODE = 0x0101021B
VERSION_NAME = 0x0101021C


def patch_manifest(data):
    data = bytearray(data)
    assert struct.unpack_from('<HHI', data, 0)[0] == 0x0003, 'не AXML'
    pos = 8
    strings = []
    res_map = []
    sp_off = None
    sp = None
    done = {'code': False, 'name': False}
    while pos < len(data):
        ctype, hsize, csize = struct.unpack_from('<HHI', data, pos)
        if ctype == 0x0001:  # string pool
            count, _styles, flags, str_start, _ = struct.unpack_from('<IIIII', data, pos + 8)
            utf8 = bool(flags & 0x100)
            offs = struct.unpack_from('<%dI' % count, data, pos + hsize)
            sp_off = pos
            sp = (count, utf8, str_start, offs)
            for o in offs:
                p = pos + str_start + o
                if utf8:
                    n = data[p]; p += 2 if n & 0x80 else 1
                    n = data[p]; p += 2 if n & 0x80 else 1
                    strings.append((p, bytes(data[p:p + n]).decode('utf-8'), 'utf8'))
                else:
                    n = struct.unpack_from('<H', data, p)[0]
                    p += 2
                    strings.append((p, bytes(data[p:p + 2 * n]).decode('utf-16-le'), 'utf16'))
        elif ctype == 0x0180:  # resource map
            res_map = list(struct.unpack_from('<%dI' % ((csize - hsize) // 4), data, pos + hsize))
        elif ctype == 0x0102:  # start element
            ext = pos + hsize
            _ns, name, attr_start, attr_size, attr_count = struct.unpack_from('<IIHHH', data, ext)
            if strings[name][1] == 'manifest':
                for k in range(attr_count):
                    a = ext + attr_start + k * attr_size
                    _ns, aname, raw, _sz, _r0, dtype, value = struct.unpack_from('<IIIHBBI', data, a)
                    rid = res_map[aname] if aname < len(res_map) else 0
                    if rid == VERSION_CODE:
                        assert value == old_code, 'versionCode в манифесте %d' % value
                        struct.pack_into('<I', data, a + 16, new_code)
                        done['code'] = True
                    elif rid == VERSION_NAME:
                        sidx = raw if raw != 0xFFFFFFFF else value
                        p, s, enc = strings[sidx]
                        assert s == old_ver and len(new_ver) == len(old_ver), 'versionName в манифесте %r' % s
                        data[p:p + (len(s) * (1 if enc == 'utf8' else 2))] = new_ver.encode('utf-8' if enc == 'utf8' else 'utf-16-le')
                        done['name'] = True
        pos += csize
    assert all(done.values()), done
    return bytes(data)


zin = zipfile.ZipFile(src)
zout = zipfile.ZipFile(dst, 'w')
for info in zin.infolist():
    data = zin.read(info.filename)
    if info.filename == 'assets/index.android.bundle':
        data = open(bundle, 'rb').read()
    elif info.filename == 'assets/app.config':
        cfg = json.loads(data)
        assert cfg['version'] == old_ver
        cfg['version'] = new_ver
        cfg.setdefault('android', {})['versionCode'] = new_code
        data = json.dumps(cfg, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    elif info.filename == 'AndroidManifest.xml':
        data = patch_manifest(data)
    out = zipfile.ZipInfo(info.filename, date_time=info.date_time)
    out.compress_type = info.compress_type
    out.external_attr = info.external_attr
    zout.writestr(out, data)
zout.close()
print('ok', dst)
