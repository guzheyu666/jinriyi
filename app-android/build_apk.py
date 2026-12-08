"""打包成 APK：aapt2 编资源 → javac 编 Java → d8 转 dex → 塞回包 → 对齐 → 签名。
不依赖 Gradle，所以不需要再下几百兆的 Maven 依赖。"""
import os, glob, shutil, subprocess, sys, zipfile

B = r"C:\Users\JXGM\jinriyi-build"
SDK = os.path.join(B, "sdk")
APP = os.path.join(B, "app")
OUT = os.path.join(B, "out")
BT = os.path.join(SDK, "build-tools", "34.0.0")
ANDROID_JAR = os.path.join(SDK, "platforms", "android-34", "android.jar")

JDK = None
for name in os.listdir(B):
    if name.lower().startswith("jdk") and os.path.isdir(os.path.join(B, name)):
        JDK = os.path.join(B, name)
if JDK is None:
    sys.exit("找不到 JDK 目录")

env = os.environ.copy()
env["JAVA_HOME"] = JDK
env["PATH"] = os.path.join(JDK, "bin") + ";" + env["PATH"]

AAPT2 = os.path.join(BT, "aapt2.exe")
D8 = os.path.join(BT, "d8.bat")
ZIPALIGN = os.path.join(BT, "zipalign.exe")
APKSIGNER = os.path.join(BT, "apksigner.bat")
KEYTOOL = os.path.join(JDK, "bin", "keytool.exe")

APK_NAME = "今日宜.apk"
KEYSTORE = os.path.join(OUT, "jinriyi.jks")
STORE_PASS = "jinriyipass"


def run(args, timeout=900, show=False):
    p = subprocess.run(args, env=env, capture_output=True, text=True,
                       timeout=timeout, encoding="utf-8", errors="replace")
    out = ((p.stdout or "") + (p.stderr or "")).strip()
    if show or p.returncode != 0:
        print("   ", out[-1200:])
    return p.returncode, out


def step(title, args, **kw):
    print("== " + title)
    rc, out = run(args, **kw)
    if rc != 0:
        print("!! 失败，退出码", rc)
        sys.exit(1)
    return out


if os.path.isdir(OUT):
    shutil.rmtree(OUT)
os.makedirs(os.path.join(OUT, "gen"))
os.makedirs(os.path.join(OUT, "classes"))
os.makedirs(os.path.join(OUT, "dex"))

# 1) 编译资源
res_zip = os.path.join(OUT, "res.zip")
step("aapt2 compile（资源）", [AAPT2, "compile", "--dir", os.path.join(APP, "res"), "-o", res_zip])

# 2) 链接资源 + manifest + assets → 基础 APK（同时生成 R.java）
base_apk = os.path.join(OUT, "base.apk")
step("aapt2 link（生成基础 APK）", [
    AAPT2, "link", "-o", base_apk,
    "-I", ANDROID_JAR,
    "--manifest", os.path.join(APP, "AndroidManifest.xml"),
    "-R", res_zip,
    "-A", os.path.join(APP, "assets"),
    "--java", os.path.join(OUT, "gen"),
    "--min-sdk-version", "24",
    "--target-sdk-version", "34",
    "--version-code", "1",
    "--version-name", "1.0",
    "--auto-add-overlay",
])

# 3) 编译 Java
classes_dir = os.path.join(OUT, "classes")
step("javac（编译 Java）", [
    os.path.join(JDK, "bin", "javac.exe"),
    "-encoding", "UTF-8", "-source", "8", "-target", "8",
    "-classpath", ANDROID_JAR,
    "-d", classes_dir,
    os.path.join(APP, "src", "com", "guzheyu", "jinriyi", "MainActivity.java"),
    os.path.join(OUT, "gen", "com", "guzheyu", "jinriyi", "R.java"),
])

# 4) 转 dex
dex_dir = os.path.join(OUT, "dex")
class_files = glob.glob(os.path.join(classes_dir, "**", "*.class"), recursive=True)
print("== d8（转 dex），class 文件", len(class_files), "个")
rc, out = run([D8, "--lib", ANDROID_JAR, "--min-api", "24", "--output", dex_dir] + class_files)
if rc != 0:
    print(out[-1200:])
    sys.exit(1)
if not os.path.exists(os.path.join(dex_dir, "classes.dex")):
    print("!! 没生成 classes.dex")
    sys.exit(1)

# 5) 把 classes.dex 塞进基础 APK
print("== 把 classes.dex 放进 APK")
with zipfile.ZipFile(base_apk, "a", zipfile.ZIP_DEFLATED) as z:
    z.write(os.path.join(dex_dir, "classes.dex"), "classes.dex")

# 6) 对齐
aligned = os.path.join(OUT, "aligned.apk")
step("zipalign（4 字节对齐）", [ZIPALIGN, "-f", "4", base_apk, aligned])

# 7) 生成签名用的 keystore（只做一次）
if not os.path.exists(KEYSTORE):
    print("== 生成签名证书")
    step("keytool", [
        KEYTOOL, "-genkeypair", "-keystore", KEYSTORE, "-alias", "jinriyi",
        "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000",
        "-storepass", STORE_PASS, "-keypass", STORE_PASS,
        "-dname", "CN=jinriyi, OU=student, O=jinriyi, L=Kaifeng, ST=Henan, C=CN",
    ])

# 8) 签名
final_apk = os.path.join(OUT, APK_NAME)
step("apksigner（签名）", [
    APKSIGNER, "sign", "--ks", KEYSTORE,
    "--ks-pass", "pass:" + STORE_PASS,
    "--key-pass", "pass:" + STORE_PASS,
    "--out", final_apk, aligned,
])

# 9) 验证
print("== 验证签名")
rc, out = run([APKSIGNER, "verify", "--verbose", final_apk], show=True)
print("== APK 信息")
rc2, badging = run([AAPT2, "dump", "badging", final_apk])
for line in badging.splitlines()[:8]:
    print("   " + line)

size = os.path.getsize(final_apk)
print("\n完成:", final_apk)
print("大小: %.1f MB" % (size / 1024 / 1024))
