# -*- coding: utf-8 -*-
"""把 aapt2 产出的 base.apk 与 d8 产出的 classes.dex 合成未签名 APK。
resources.arsc 必须保持不压缩，否则 Android 11+ 无法安装。"""

import os
import sys
import zipfile


def main(base_apk, dex_path, out_apk):
    if not os.path.exists(base_apk):
        raise SystemExit("缺少 base.apk")
    if not os.path.exists(dex_path):
        raise SystemExit("缺少 classes.dex")

    zin = zipfile.ZipFile(base_apk, "r")
    zout = zipfile.ZipFile(out_apk, "w")

    for info in zin.infolist():
        if info.filename == "classes.dex":
            continue
        data = zin.read(info.filename)
        ct = info.compress_type
        if info.filename == "resources.arsc":
            ct = zipfile.ZIP_STORED
        zi = zipfile.ZipInfo(info.filename, date_time=(2026, 1, 1, 0, 0, 0))
        zi.compress_type = ct
        zi.external_attr = info.external_attr
        zout.writestr(zi, data)

    with open(dex_path, "rb") as f:
        dex = f.read()
    zi = zipfile.ZipInfo("classes.dex", date_time=(2026, 1, 1, 0, 0, 0))
    zi.compress_type = zipfile.ZIP_STORED
    zout.writestr(zi, dex)

    zout.close()
    zin.close()
    print("packed ->", out_apk, os.path.getsize(out_apk), "bytes")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3])
