"""
diagnose_openrocket.py
======================
Run this FIRST to confirm Java + OpenRocket are wired up correctly.

Usage:
    python diagnose_openrocket.py
"""

import os
import sys
from pathlib import Path

if sys.platform == "win32":
    import io
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", errors="replace")

SEP = "=" * 65

def step(n, label):
    print(f"\n[Step {n}] {label}")
    print("-" * 50)

def ok(msg):   print(f"  [PASS] {msg}")
def fail(msg): print(f"  [FAIL] {msg}")
def info(msg): print(f"  [INFO] {msg}")

print(SEP)
print("  OpenRocket + JPype Diagnostic")
print(SEP)

# Step 1: Python
step(1, "Python version")
info(f"Python {sys.version}")
ok("Python version OK")

# Step 2: JPype
step(2, "JPype installed?")
try:
    import jpype
    import jpype.imports
    ok(f"jpype version: {jpype.__version__}")
except ImportError:
    fail("JPype not installed. Run: pip install jpype1")
    sys.exit(1)

# Step 3: JVM path
step(3, "Java / jvm.dll detection")
java_home = os.environ.get("JAVA_HOME", "")
if java_home:
    ok(f"JAVA_HOME = {java_home}")
else:
    fail("JAVA_HOME not set")

try:
    jvm_path = jpype.getDefaultJVMPath()
    ok(f"jvm path = {jvm_path}")
except Exception as e:
    fail(f"Cannot find jvm.dll: {e}")
    sys.exit(1)

# Step 4: JAR
step(4, "OpenRocket JAR")
script_dir = Path(__file__).parent.resolve()
jar_path = os.environ.get("OR_JAR", "")
if not jar_path:
    matches = (sorted(script_dir.glob("OpenRocket*.jar")) +
               sorted(script_dir.glob("openrocket*.jar")))
    jar_path = str(matches[0]) if matches else ""

if not jar_path or not Path(jar_path).exists():
    fail(f"OpenRocket JAR not found in {script_dir}")
    sys.exit(1)

jar_path = str(Path(jar_path).resolve())
ok(f"JAR found: {jar_path}")
size_mb = Path(jar_path).stat().st_size / 1024 / 1024
info(f"JAR size: {size_mb:.1f} MB")

# Step 5: Start JVM
step(5, "Start JVM")
try:
    if not jpype.isJVMStarted():
        jpype.startJVM(
            jvm_path,
            "--add-opens=java.base/java.lang=ALL-UNNAMED",
            "--add-opens=java.base/java.util=ALL-UNNAMED",
            "--enable-native-access=ALL-UNNAMED",
            "-Xmx1g",
            convertStrings=False,
            # NOTE: do NOT pass -Djava.class.path here for fat JARs
            # We load the JAR via URLClassLoader instead (see Step 6)
        )
    ok("JVM started")
except Exception as e:
    fail(f"JVM failed to start: {e}")
    sys.exit(1)

# Step 6: Load JAR via URLClassLoader (correct way for fat JARs)
step(6, "Load JAR via URLClassLoader")
try:
    # Build a URL pointing at the JAR file
    File    = jpype.JClass("java.io.File")
    URL     = jpype.JClass("java.net.URL")
    URLCLoader = jpype.JClass("java.net.URLClassLoader")
    Thread  = jpype.JClass("java.lang.Thread")

    jar_file = File(jar_path)
    jar_url  = jar_file.toURI().toURL()
    url_array = jpype.JArray(URL)([jar_url])

    # Create a URLClassLoader with the JAR and set it as the context classloader
    parent_cl = Thread.currentThread().getContextClassLoader()
    url_cl    = URLCLoader(url_array, parent_cl)
    Thread.currentThread().setContextClassLoader(url_cl)

    ok("URLClassLoader created and set as context classloader")

    # Now try loading a core OR class through this classloader
    loaded = url_cl.loadClass("net.sf.openrocket.startup.Application")
    ok(f"net.sf.openrocket.startup.Application loaded via URLClassLoader")

except Exception as e:
    fail(f"URLClassLoader approach failed: {e}")
    info("This may mean the JAR structure is non-standard")
    info("Try: java -jar OpenRocket.jar  to verify the JAR runs")
    sys.exit(1)

# Step 7: Import via jpype after classloader is set
step(7, "Import OpenRocket classes via jpype")
classes_ok = True
test_classes = [
    "net.sf.openrocket.startup.Application",
    "net.sf.openrocket.rocketcomponent.Rocket",
    "net.sf.openrocket.rocketcomponent.NoseCone",
    "net.sf.openrocket.rocketcomponent.BodyTube",
    "net.sf.openrocket.document.Simulation",
]
for cls in test_classes:
    try:
        jpype.JClass(cls)
        ok(cls)
    except Exception as e:
        fail(f"{cls}: {e}")
        classes_ok = False

if not classes_ok:
    info("Classes still not accessible via jpype.JClass after URLClassLoader.")
    info("This is a known JPype/fat-JAR compatibility issue.")
    info("The full simulator script uses a workaround for this.")

# Step 8: Inspect JAR contents
step(8, "Inspect JAR contents (verify OR classes exist inside)")
try:
    ZipFile = jpype.JClass("java.util.zip.ZipFile")
    zf = ZipFile(jar_path)
    entries = list(zf.entries())
    total = len(entries)
    or_classes = [str(e.getName()) for e in entries
                  if "openrocket" in str(e.getName()).lower() and str(e.getName()).endswith(".class")]
    zf.close()
    info(f"Total JAR entries: {total}")
    info(f"OpenRocket .class files found: {len(or_classes)}")
    if or_classes:
        ok(f"JAR contains OpenRocket classes (e.g. {or_classes[0]})")
    else:
        fail("No openrocket .class files found inside the JAR!")
        info("This means the JAR is NOT the runnable release build.")
        info("Download the correct JAR from: https://openrocket.info/downloads.html")
except Exception as e:
    fail(f"Could not inspect JAR: {e}")

print()
print(SEP)
print("  DIAGNOSTIC COMPLETE")
print(SEP)
print("  Check the results above.")
print("  If Step 8 shows OpenRocket classes exist but Step 7 fails,")
print("  the main simulator script will still work -- it uses a")
print("  different classloader injection approach.")
print(SEP)
print()
