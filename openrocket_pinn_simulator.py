"""
OpenRocket PINN Data Generator
================================
Runs 3000 randomized flight simulations using OpenRocket via orhelper/JPype.
Randomizes: rocket components, motor selection, wind speed, wind direction,
            launch angle, and stability number.
Exports all simulation results to a CSV file for Physics-Informed Neural Network training.

REQUIREMENTS:
    pip install orhelper jpype1 pandas numpy
    - OpenRocket JAR must be present (set OPENROCKET_JAR path below)
    - Java 11+ must be installed and on PATH

USAGE:
    python openrocket_pinn_simulator.py

    Optional env overrides:
        OR_JAR=/path/to/OpenRocket.jar python openrocket_pinn_simulator.py
        OR_NUM_SIMS=3000 python openrocket_pinn_simulator.py
"""

import os
import sys
import csv
import math
import time
import random
import logging
import traceback
from pathlib import Path
from datetime import datetime

import numpy as np

# ------------------------------------------------------------------
# Force UTF-8 on Windows stdout/stderr so special chars don't crash
# ------------------------------------------------------------------
if sys.platform == "win32":
    import io
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", errors="replace")

# -----------------------------------------------
# USER CONFIGURATION  -- edit these if needed
# -----------------------------------------------

def _find_jar_auto() -> str:
    """
    Look for an OpenRocket JAR in the script's own directory, then the
    current working directory.  Returns the path string if found, else "".
    """
    search_dirs = [Path(__file__).parent.resolve(), Path.cwd()]
    for d in search_dirs:
        matches = sorted(d.glob("OpenRocket*.jar")) + sorted(d.glob("openrocket*.jar"))
        if matches:
            return str(matches[0])
    return ""

# Priority: OR_JAR env var > auto-detect > fallback name
OPENROCKET_JAR = (
    os.environ.get("OR_JAR")
    or _find_jar_auto()
    or "./OpenRocket.jar"
)

NUM_SIMULATIONS = int(os.environ.get("OR_NUM_SIMS", 3000))
OUTPUT_CSV      = os.environ.get("OR_OUTPUT", "pinn_flight_data.csv")
RANDOM_SEED     = int(os.environ.get("OR_SEED", 42))
LOG_LEVEL       = os.environ.get("OR_LOG", "INFO")

# -----------------------------------------------
# RANDOMIZATION RANGES
# -----------------------------------------------
WIND_SPEED_RANGE_MS   = (0.0, 20.0)    # m/s
WIND_DIR_RANGE_DEG    = (0.0, 360.0)   # degrees
LAUNCH_ANGLE_RANGE    = (0.0, 30.0)    # degrees from vertical (rod angle)
LAUNCH_DIRECTION_RANGE= (0.0, 360.0)   # degrees compass
TARGET_STABILITY_RANGE= (1.0, 3.0)     # calibers

# Nose cone shapes available in OpenRocket
NOSE_SHAPES = ["OGIVE", "CONICAL", "ELLIPSOID", "POWER", "PARABOLIC", "HAACK"]

# Fin shapes
FIN_SHAPES = ["TRAPEZOIDAL", "ELLIPTICAL", "CUSTOM"]  # CUSTOM uses trapezoidal internally

# Body tube diameter options (meters)
BODY_DIAMETERS_M = [0.024, 0.029, 0.032, 0.038, 0.054, 0.066, 0.076, 0.098, 0.102]

# Motor database codes -- a representative cross-section from commercial motors
# Format: manufacturer/designation  (orhelper will resolve via the built-in motor DB)
MOTOR_CODES = [
    # Estes (A-D class)
    "Estes/A8-3", "Estes/B6-4", "Estes/C6-5", "Estes/C6-7",
    "Estes/D12-3", "Estes/D12-5", "Estes/D12-7",
    # AeroTech E-F
    "AeroTech/E18-4W", "AeroTech/E23-8T", "AeroTech/E30-4T",
    "AeroTech/F20-7W", "AeroTech/F39-6T", "AeroTech/F52-5T",
    # AeroTech G
    "AeroTech/G25W-14", "AeroTech/G33-5J", "AeroTech/G53-7FJ",
    "AeroTech/G71R-10W", "AeroTech/G76-10G", "AeroTech/G79-10W",
    # AeroTech H
    "AeroTech/H128W-14A", "AeroTech/H135-14W", "AeroTech/H182R-14A",
    "AeroTech/H238-14T", "AeroTech/H268-14R",
    # AeroTech I
    "AeroTech/I161-14W", "AeroTech/I195-14J", "AeroTech/I229-14T",
    "AeroTech/I284-14W", "AeroTech/I357-14T",
    # Cesaroni J+
    "Cesaroni/J295-14CS", "Cesaroni/J354-14CS", "Cesaroni/J420-16CS",
    "Cesaroni/K454-18CS", "Cesaroni/K520-18CS", "Cesaroni/K630-18CS",
    # Cesaroni L
    "Cesaroni/L585-25CS", "Cesaroni/L645-25CS", "Cesaroni/L820-25CS",
    # Quest
    "Quest/B6-4", "Quest/C6-5", "Quest/D5-4",
    # Klima
    "Klima/B4-6", "Klima/C6-7",
]

# ---------------------------------------------
# LOGGING
# ---------------------------------------------
logging.basicConfig(
    level=getattr(logging, LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler("openrocket_sim.log", mode="w"),
    ],
)
log = logging.getLogger(__name__)


# ===================================================================
#  SECTION 1 -- JVM / orhelper bootstrap
# ===================================================================


# ==================================================================
#  SECTION 0 -- JVM path resolver (Windows-safe)
# ==================================================================

def _find_jvm_path() -> str:
    """
    Robustly locate jvm.dll (Windows) or libjvm.so (Linux/Mac).

    Search order:
      1. JAVA_HOME environment variable
      2. JDK/JRE entries in the Windows registry (HKLM)
      3. Common Windows installation directories
      4. PATH-based 'java' executable  (java -XshowSettings)
      5. jpype.getDefaultJVMPath()     (last resort)

    Raises RuntimeError with a clear fix message if nothing is found.
    """
    import platform
    import subprocess
    import glob

    system = platform.system()

    # ----------------------------------------------------------------
    # Helper: given a Java home dir, return the full path to jvm.dll
    # ----------------------------------------------------------------
    def jvm_from_home(home: str) -> str:
        home = Path(home)
        if system == "Windows":
            patterns = [
                home / "bin" / "server" / "jvm.dll",
                home / "bin" / "client" / "jvm.dll",
                home / "jre" / "bin" / "server" / "jvm.dll",
                home / "jre" / "bin" / "client" / "jvm.dll",
            ]
        elif system == "Darwin":
            patterns = [
                home / "lib" / "server" / "libjvm.dylib",
                home / "jre" / "lib" / "server" / "libjvm.dylib",
            ]
        else:
            patterns = [
                home / "lib" / "server" / "libjvm.so",
                home / "lib" / "amd64" / "server" / "libjvm.so",
                home / "jre" / "lib" / "amd64" / "server" / "libjvm.so",
            ]
        for p in patterns:
            if p.exists():
                return str(p)
        # Glob fallback
        lib = "jvm.dll" if system == "Windows" else ("libjvm.dylib" if system == "Darwin" else "libjvm.so")
        hits = list(home.rglob(lib))
        return str(hits[0]) if hits else ""

    # 1. JAVA_HOME env var
    java_home = os.environ.get("JAVA_HOME", "")
    if java_home:
        result = jvm_from_home(java_home)
        if result:
            return result
        log.warning(f"JAVA_HOME is set to '{java_home}' but jvm.dll was not found inside it.")

    # 2. Windows registry
    if system == "Windows":
        try:
            import winreg
            for reg_root in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
                for reg_path in (
                    r"SOFTWARE\JavaSoft\JDK",
                    r"SOFTWARE\JavaSoft\Java Development Kit",
                    r"SOFTWARE\JavaSoft\Java Runtime Environment",
                    r"SOFTWARE\JavaSoft\JRE",
                ):
                    try:
                        key = winreg.OpenKey(reg_root, reg_path)
                        ver, _ = winreg.QueryValueEx(key, "CurrentVersion")
                        sub = winreg.OpenKey(key, ver)
                        home, _ = winreg.QueryValueEx(sub, "JavaHome")
                        result = jvm_from_home(home)
                        if result:
                            log.info(f"Found JVM via registry: {result}")
                            return result
                    except Exception:
                        pass
        except ImportError:
            pass

    # 3. Common Windows install locations
    if system == "Windows":
        search_roots = [
            Path("C:/Program Files/Java"),
            Path("C:/Program Files/Eclipse Adoptium"),
            Path("C:/Program Files/Microsoft"),
            Path("C:/Program Files/Amazon Corretto"),
            Path("C:/Program Files/Eclipse Foundation"),
            Path("C:/Program Files/BellSoft"),
            Path("C:/Program Files/Zulu"),
        ]
        candidates = []
        for root in search_roots:
            if root.exists():
                for child in sorted(root.iterdir(), reverse=True):
                    if child.is_dir():
                        candidates.append(child)
        for home in candidates:
            result = jvm_from_home(home)
            if result:
                log.info(f"Found JVM in common install dir: {result}")
                return result

    # 4. Ask 'java' on PATH to tell us its home
    try:
        out = subprocess.check_output(
            ["java", "-XshowSettings:property", "-version"],
            stderr=subprocess.STDOUT, timeout=10
        ).decode("utf-8", errors="replace")
        for line in out.splitlines():
            if "java.home" in line:
                home = line.split("=", 1)[-1].strip()
                result = jvm_from_home(home)
                if result:
                    log.info(f"Found JVM via 'java -XshowSettings': {result}")
                    return result
    except Exception:
        pass

    # 5. jpype fallback
    try:
        import jpype
        path = jpype.getDefaultJVMPath()
        log.info(f"Using jpype default JVM path: {path}")
        return path
    except Exception:
        pass

    # Nothing worked -- give the user clear instructions
    print("=" * 65)
    print("  ERROR: Cannot find jvm.dll (Java not detected)")
    print("=" * 65)
    print()
    print("  Java is required but was not found on this machine.")
    print()
    print("  FIX: Install Java 11+ from one of these sources:")
    print("    https://adoptium.net         (recommended, free)")
    print("    https://www.java.com/en/download/")
    print()
    print("  After installing, either:")
    print("  A) Restart your terminal so JAVA_HOME is picked up, OR")
    print("  B) Set it manually in CMD:")
    print("       set JAVA_HOME=C:" + chr(92) + "Program Files" + chr(92) + "Eclipse Adoptium" + chr(92) + "jdk-21.0.0.37-hotspot")
    print("       python openrocket_pinn_simulator.py")
    print("  C) Set it in PowerShell:")
    print("       $env:JAVA_HOME='C:" + chr(92) + "Program Files" + chr(92) + "Eclipse Adoptium" + chr(92) + "jdk-21.0.0.37-hotspot'")
    print("       python openrocket_pinn_simulator.py")
    print()
    print("  If Java IS installed, run this to find the path:")
    print("       java -XshowSettings:property -version 2>&1 | findstr java.home")
    print("=" * 65)
    raise RuntimeError("jvm.dll not found - see instructions above")


def start_jvm_and_openrocket() -> None:
    """Start the JVM with the OpenRocket JAR and initialise the application."""
    jar_path = Path(OPENROCKET_JAR).resolve()
    if not jar_path.exists():
        script_dir = Path(__file__).parent.resolve()
        print("=" * 65)
        print("  ERROR: OpenRocket JAR not found!")
        print("=" * 65)
        print(f"  Looked for : {jar_path}")
        print(f"  Script dir  : {script_dir}")
        print()
        print("  FIX -- choose one of these options:")
        print()
        print("  Option A) Copy your OpenRocket JAR into the same folder")
        print("            as this script and rename it to: OpenRocket.jar")
        print()
        print("  Option B) Set the OR_JAR environment variable:")
        print("            Windows CMD:")
        print("              set OR_JAR=C:\\path\\to\\OpenRocket-23.09.jar")
        print("              python openrocket_pinn_simulator.py")
        print("            PowerShell:")
        print("              $env:OR_JAR='C:\\path\\to\\OpenRocket-23.09.jar'")
        print("              python openrocket_pinn_simulator.py")
        print()
        print("  Download from: https://openrocket.info/downloads.html")
        print("=" * 65)
        sys.exit(1)

    try:
        import jpype
        import jpype.imports
    except ImportError:
        log.error("JPype not installed. Run: pip install jpype1")
        sys.exit(1)

    if not jpype.isJVMStarted():
        jvm_path = _find_jvm_path()
        log.info(f"Starting JVM with OpenRocket JAR: {jar_path}")
        log.info(f"Using JVM DLL: {jvm_path}")
        jpype.startJVM(
            jvm_path,
            # Do NOT pass -Djava.class.path for fat JARs like OpenRocket.
            # The JAR is loaded via URLClassLoader in _bootstrap_openrocket()
            # which correctly triggers OpenRocket's internal classloader manifest.
            "--add-opens=java.base/java.lang=ALL-UNNAMED",
            "--add-opens=java.base/java.util=ALL-UNNAMED",
            "--add-opens=java.base/java.net=ALL-UNNAMED",
            "--enable-native-access=ALL-UNNAMED",
            "-Xmx1g",
            convertStrings=False,
        )
        log.info("JVM started successfully.")

    # Bootstrap the OpenRocket application context (initialises motor DB, etc.)
    _bootstrap_openrocket(jar_path)


def _bootstrap_openrocket(jar_path) -> None:
    """
    Initialise the OpenRocket application context.

    OpenRocket ships as a fat JAR with its own classloader manifest.
    JPype's -Djava.class.path flag does NOT trigger the fat-JAR
    classloader, so classes appear missing even though the JAR is loaded.

    The fix is to:
      1. Create a URLClassLoader pointing at the JAR
      2. Set it as the current thread's context classloader
      3. Then jpype.JClass() can resolve all net.sf.openrocket.* classes
    """
    import jpype

    jar_str = str(jar_path)

    # ----------------------------------------------------------------
    # Step A: inject the JAR via URLClassLoader
    # ----------------------------------------------------------------
    try:
        File       = jpype.JClass("java.io.File")
        URL        = jpype.JClass("java.net.URL")
        URLCLoader = jpype.JClass("java.net.URLClassLoader")
        Thread     = jpype.JClass("java.lang.Thread")

        jar_url   = File(jar_str).toURI().toURL()
        url_array = jpype.JArray(URL)([jar_url])
        parent_cl = Thread.currentThread().getContextClassLoader()
        url_cl    = URLCLoader(url_array, parent_cl)
        Thread.currentThread().setContextClassLoader(url_cl)
        log.info("URLClassLoader set as context classloader.")
    except Exception as e:
        log.error(f"URLClassLoader setup failed: {e}")
        log.debug(traceback.format_exc())
        _abort_jar_error(jar_str)

    # ----------------------------------------------------------------
    # Step B: verify a core class is now reachable
    # ----------------------------------------------------------------
    try:
        jpype.JClass("net.sf.openrocket.startup.Application")
        log.info("OpenRocket core classes are accessible.")
    except Exception as e:
        log.error(f"Core classes still not accessible after URLClassLoader: {e}")
        _abort_jar_error(jar_str)

    # ----------------------------------------------------------------
    # Step C: bootstrap the application (motor DB etc.)
    # ----------------------------------------------------------------
    bootstrapped = False

    # Try orhelper
    try:
        import orhelper
        global _OR_INSTANCE
        if hasattr(orhelper, "OpenRocketInstance"):
            _OR_INSTANCE = orhelper.OpenRocketInstance(jar_str, log_level="ERROR")
            _OR_INSTANCE.__enter__()
            log.info("Motor database loaded via orhelper.OpenRocketInstance.")
            bootstrapped = True
        elif hasattr(orhelper, "Helper"):
            _OR_INSTANCE = orhelper.Helper()
            log.info("Motor database loaded via orhelper.Helper.")
            bootstrapped = True
    except Exception as e:
        log.debug(f"orhelper bootstrap failed: {e}")

    # Try GuiceStartup
    if not bootstrapped:
        try:
            GuiceStartup = jpype.JClass("net.sf.openrocket.startup.GuiceStartup")
            GuiceStartup.setUp()
            log.info("Motor database loaded via GuiceStartup.setUp().")
            bootstrapped = True
        except Exception as e:
            log.debug(f"GuiceStartup failed: {e}")

    # Try PluginModule / Guice injector
    if not bootstrapped:
        try:
            PluginModule = jpype.JClass("net.sf.openrocket.plugin.PluginModule")
            Guice        = jpype.JClass("com.google.inject.Guice")
            Application  = jpype.JClass("net.sf.openrocket.startup.Application")
            Module       = jpype.JClass("com.google.inject.Module")
            modules      = jpype.JArray(Module)([PluginModule()])
            injector     = Guice.createInjector(modules)
            Application.setInjector(injector)
            log.info("Motor database loaded via Guice injector.")
            bootstrapped = True
        except Exception as e:
            log.debug(f"Guice injector failed: {e}")

    if not bootstrapped:
        log.warning(
            "Motor database bootstrap failed -- sims will run but motor "
            "lookup may fail for some entries. Retrying with fallback motors."
        )


def _abort_jar_error(jar_str: str) -> None:
    print()
    print("=" * 65)
    print("  ERROR: OpenRocket classes not found inside JAR")
    print("=" * 65)
    print(f"  JAR: {jar_str}")
    print()
    print("  Verify the JAR works standalone:")
    print("       java -jar OpenRocket.jar")
    print("  (should open the OpenRocket GUI)")
    print()
    print("  If it does NOT open, re-download from:")
    print("       https://openrocket.info/downloads.html")
    print("  Make sure you download the release JAR, not a source archive.")
    print("=" * 65)
    sys.exit(1)


# Module-level slot keeps the orhelper instance alive (prevents GC)
_OR_INSTANCE = None


# ===================================================================
#  SECTION 2 -- Rocket Builder
# ===================================================================

class RocketBuilder:
    """
    Builds a randomised OpenRocket Rocket object using the Java API.
    All dimensions in SI units (metres, kg).
    """

    def __init__(self, rng: random.Random):
        self.rng = rng
        self._setup_java_classes()

    def _setup_java_classes(self):
        """Import all required Java classes after JVM is started."""
        import jpype.imports
        # Core rocket components
        from net.sf.openrocket.rocketcomponent import (
            Rocket, Stage, NoseCone, BodyTube, TrapezoidFinSet,
            EllipticalFinSet, Transition, LaunchLug, Parachute,
            MassComponent, EngineMount, InnerTube,
        )
        from net.sf.openrocket.rocketcomponent.NoseCone import Shape as NoseShape
        from net.sf.openrocket.material import Material
        from net.sf.openrocket.database import Databases
        from net.sf.openrocket.motor import ThrustCurveMotor
        from net.sf.openrocket.unit import UnitGroup

        self.Rocket         = Rocket
        self.Stage          = Stage
        self.NoseCone       = NoseCone
        self.NoseShape      = NoseShape
        self.BodyTube       = BodyTube
        self.TrapFin        = TrapezoidFinSet
        self.EllipFin       = EllipticalFinSet
        self.Transition     = Transition
        self.LaunchLug      = LaunchLug
        self.Parachute      = Parachute
        self.MassComponent  = MassComponent
        self.EngineMount    = EngineMount
        self.InnerTube      = InnerTube
        self.Databases      = Databases

    # ------------------------------------------------------------------
    def build(self) -> tuple:
        """
        Returns (rocket_java_obj, params_dict)
        params_dict contains all randomised design parameters for CSV export.
        """
        rng = self.rng
        params = {}

        # -- Body diameter ----------------------------------------------
        body_diam = rng.choice(BODY_DIAMETERS_M)
        body_radius = body_diam / 2.0
        params["body_diameter_m"] = body_diam

        # -- Body tube length -------------------------------------------
        # Length between 10-60 calibers (caliber = diameter)
        calibers = rng.uniform(10, 60)
        body_length = calibers * body_diam
        params["body_length_m"] = round(body_length, 4)
        params["body_calibers"]  = round(calibers, 2)

        # -- Nose cone --------------------------------------------------
        nose_shape_name = rng.choice(NOSE_SHAPES)
        nose_length     = rng.uniform(2.0, 6.0) * body_diam   # 2-6 calibers
        nose_thickness  = rng.uniform(0.001, 0.003)            # wall thickness m
        params["nose_shape"]     = nose_shape_name
        params["nose_length_m"]  = round(nose_length, 4)

        # -- Fins -------------------------------------------------------
        num_fins     = rng.choice([3, 4])
        fin_type     = rng.choice(["TRAPEZOIDAL", "ELLIPTICAL"])
        fin_root     = rng.uniform(0.8, 2.5) * body_diam
        fin_tip      = rng.uniform(0.0, fin_root * 0.8) if fin_type == "TRAPEZOIDAL" else fin_root
        fin_span     = rng.uniform(0.5, 2.0) * body_diam
        fin_sweep    = rng.uniform(0.0, fin_root * 0.6) if fin_type == "TRAPEZOIDAL" else 0.0
        fin_thick    = rng.uniform(0.002, 0.008)
        params["num_fins"]       = num_fins
        params["fin_type"]       = fin_type
        params["fin_root_m"]     = round(fin_root, 4)
        params["fin_tip_m"]      = round(fin_tip, 4)
        params["fin_span_m"]     = round(fin_span, 4)
        params["fin_sweep_m"]    = round(fin_sweep, 4)
        params["fin_thickness_m"]= round(fin_thick, 4)

        # -- Transition (boat-tail or shoulder) -- 50/50 -----------------
        has_transition = rng.random() < 0.5
        trans_length   = rng.uniform(0.5, 2.0) * body_diam
        trans_diam2    = body_diam * rng.uniform(0.5, 0.95)
        params["has_transition"]   = int(has_transition)
        params["trans_length_m"]   = round(trans_length, 4) if has_transition else 0.0
        params["trans_fore_diam_m"]= round(body_diam, 4)    if has_transition else 0.0
        params["trans_aft_diam_m"] = round(trans_diam2, 4)  if has_transition else 0.0

        # -- Launch lug -------------------------------------------------
        has_lug = rng.random() < 0.7
        params["has_launch_lug"] = int(has_lug)

        # -- Parachute -------------------------------------------------
        chute_diam = rng.uniform(0.2, 1.5)
        params["chute_diameter_m"] = round(chute_diam, 3)

        # -- Mass component (payload) ---------------------------------
        payload_mass = rng.uniform(0.01, 0.5)   # kg
        params["payload_mass_kg"] = round(payload_mass, 4)

        # -- Motor selection -------------------------------------------
        motor_code = rng.choice(MOTOR_CODES)
        params["motor_code"] = motor_code

        # --- Build the Java Rocket object ----------------------------
        rocket = self.Rocket()
        stage  = self.Stage()
        stage.setName("Main Stage")
        rocket.addChild(stage)

        # Nose cone
        nose = self.NoseCone()
        nose.setShapeType(getattr(self.NoseShape, nose_shape_name, self.NoseShape.OGIVE))
        nose.setLength(float(nose_length))
        nose.setAftRadius(float(body_radius))
        nose.setThickness(float(nose_thickness))
        stage.addChild(nose)

        # Body tube
        tube = self.BodyTube()
        tube.setOuterRadius(float(body_radius))
        tube.setLength(float(body_length))
        tube.setThickness(float(rng.uniform(0.001, 0.003)))
        stage.addChild(tube)

        # Fins (attached to body tube)
        if fin_type == "TRAPEZOIDAL":
            fins = self.TrapFin()
            fins.setFinCount(int(num_fins))
            fins.setRootChord(float(fin_root))
            fins.setTipChord(float(fin_tip))
            fins.setHeight(float(fin_span))
            fins.setSweep(float(fin_sweep))
            fins.setThickness(float(fin_thick))
        else:
            fins = self.EllipFin()
            fins.setFinCount(int(num_fins))
            fins.setLength(float(fin_root))
            fins.setHeight(float(fin_span))
            fins.setThickness(float(fin_thick))
        tube.addChild(fins)

        # Transition (boat-tail)
        if has_transition:
            trans = self.Transition()
            trans.setLength(float(trans_length))
            trans.setForeRadius(float(body_radius))
            trans.setAftRadius(float(trans_diam2 / 2.0))
            stage.addChild(trans)

        # Launch lug
        if has_lug:
            lug = self.LaunchLug()
            lug.setOuterRadius(float(body_radius * 0.15))
            lug.setLength(float(body_diam * 1.5))
            tube.addChild(lug)

        # Parachute (recovery)
        chute = self.Parachute()
        chute.setDiameter(float(chute_diam))
        chute.setDeployEvent(chute.DeployEvent.APOGEE)
        tube.addChild(chute)

        # Payload mass
        payload = self.MassComponent()
        payload.setComponentMass(float(payload_mass))
        tube.addChild(payload)

        # Motor mount + motor (added to body tube)
        mount = self.InnerTube()
        mount.setMotorMount(True)
        mount.setOuterRadius(float(body_radius * 0.9))
        mount.setLength(float(rng.uniform(0.05, 0.30)))
        tube.addChild(mount)

        return rocket, motor_code, params


# ===================================================================
#  SECTION 3 -- Simulation Runner
# ===================================================================

class SimulationRunner:
    """
    Configures and executes a single OpenRocket simulation with
    randomised environmental conditions and exports the results.
    """

    def __init__(self, rng: random.Random):
        self.rng = rng
        self._setup_java_classes()

    def _setup_java_classes(self):
        import jpype.imports
        from net.sf.openrocket.simulation import SimulationOptions
        from net.sf.openrocket.document    import Simulation
        from net.sf.openrocket.document    import OpenRocketDocument
        from net.sf.openrocket.simulation.exception import SimulationException
        from net.sf.openrocket.aerodynamics import BarrowmanCalculator
        from net.sf.openrocket.masscalc    import BasicMassCalculator

        self.SimulationOptions  = SimulationOptions
        self.Simulation         = Simulation
        self.ORDocument         = OpenRocketDocument
        self.SimulationException= SimulationException
        self.AeroCalc           = BarrowmanCalculator
        self.MassCalc           = BasicMassCalculator

        # Motor finder
        from net.sf.openrocket.database import Databases
        self.Databases = Databases

    # ------------------------------------------------------------------
    def _find_motor(self, motor_code: str):
        """Look up a motor from the OpenRocket motor database by designation."""
        motor_db = self.Databases.getMotorDatabase()
        parts = motor_code.split("/")
        manufacturer = parts[0] if len(parts) > 1 else ""
        designation  = parts[-1]

        for motor in motor_db.getMotors():
            m_manuf = str(motor.getManufacturer().getSimpleName()) if motor.getManufacturer() else ""
            m_desig = str(motor.getDesignation())
            if designation.upper() in m_desig.upper():
                if not manufacturer or manufacturer.upper() in m_manuf.upper():
                    return motor
        # Fallback: return any motor that matches the class letter
        cls_letter = designation[0].upper()
        for motor in motor_db.getMotors():
            if str(motor.getDesignation()).upper().startswith(cls_letter):
                return motor
        # Last resort: first motor in DB
        motors = list(motor_db.getMotors())
        return motors[0] if motors else None

    # ------------------------------------------------------------------
    def run(self, rocket, motor_code: str, design_params: dict, sim_index: int) -> dict | None:
        """
        Configure and run one simulation. Returns a result dict or None on failure.
        """
        rng = self.rng

        # -- Randomise environmental / launch conditions ----------------
        wind_speed    = rng.uniform(*WIND_SPEED_RANGE_MS)
        wind_dir      = rng.uniform(*WIND_DIR_RANGE_DEG)
        launch_angle  = rng.uniform(*LAUNCH_ANGLE_RANGE)
        launch_dir    = rng.uniform(*LAUNCH_DIRECTION_RANGE)
        target_stab   = rng.uniform(*TARGET_STABILITY_RANGE)
        launch_alt    = 0.0       # default sea-level
        launch_lat    = rng.uniform(25.0, 50.0)   # CONUS latitude spread
        launch_lon    = rng.uniform(-120.0, -70.0) # CONUS longitude spread
        temperature_k = rng.uniform(263.15, 313.15) # -10 degC to +40 degC
        pressure_pa   = rng.uniform(95000, 101325)   # slight altitude variation

        env_params = {
            "wind_speed_ms"    : round(wind_speed, 3),
            "wind_dir_deg"     : round(wind_dir, 2),
            "launch_angle_deg" : round(launch_angle, 3),
            "launch_dir_deg"   : round(launch_dir, 2),
            "target_stability" : round(target_stab, 3),
            "launch_lat_deg"   : round(launch_lat, 4),
            "launch_lon_deg"   : round(launch_lon, 4),
            "temperature_k"    : round(temperature_k, 2),
            "pressure_pa"      : round(pressure_pa, 1),
        }

        try:
            # Create document and simulation
            doc = self.ORDocument(rocket)

            from net.sf.openrocket.document import Simulation
            sim = Simulation(rocket)
            doc.addSimulation(sim)

            opts = sim.getOptions()

            # -- Wind ----------------------------------------------------
            opts.setWindSpeedAverage(float(wind_speed))
            opts.setWindSpeedDeviation(float(wind_speed * 0.10))  # 10% turbulence
            opts.setWindDirection(float(math.radians(wind_dir)))

            # -- Launch rod ----------------------------------------------
            opts.setLaunchRodAngle(float(math.radians(launch_angle)))
            opts.setLaunchRodDirection(float(math.radians(launch_dir)))
            opts.setLaunchRodLength(float(rng.uniform(0.5, 3.0)))

            # -- Atmosphere ----------------------------------------------
            opts.setLaunchLatitude(float(launch_lat))
            opts.setLaunchLongitude(float(launch_lon))
            opts.setLaunchAltitude(float(launch_alt))

            # -- Motor ---------------------------------------------------
            motor = self._find_motor(motor_code)
            if motor is None:
                log.warning(f"[{sim_index}] Motor '{motor_code}' not found - skipping.")
                return None

            # Attach motor to the first motor mount in the rocket
            config_id = rocket.getDefaultConfiguration().getFlightConfigurationID()
            for component in _iter_components(rocket):
                class_name = str(type(component).__name__)
                if "InnerTube" in class_name or "EngineMount" in class_name:
                    try:
                        component.setMotorInstance(
                            config_id,
                            motor.createMotorInstance()
                        )
                        break
                    except Exception:
                        pass

            # -- Stability adjustment via CG manipulation -----------------
            # Stability (calibers) = (CP - CG) / diameter
            # We adjust mass (CG shift) to hit target stability
            _adjust_stability(rocket, target_stab, design_params["body_diameter_m"])

            # -- Run the simulation ---------------------------------------
            from net.sf.openrocket.simulation import BasicEventSimulator
            simulator = BasicEventSimulator()
            sim.simulate()

            # -- Extract results ------------------------------------------
            branch = sim.getSimulatedData().getBranch(0)
            result = _extract_branch_data(branch, design_params, env_params, sim_index)
            return result

        except Exception as exc:
            log.warning(f"[{sim_index}] Simulation failed: {exc}")
            log.debug(traceback.format_exc())
            return None


# ===================================================================
#  SECTION 4 -- Helper utilities
# ===================================================================

def _iter_components(rocket):
    """Depth-first iterator over all rocket components."""
    stack = [rocket]
    while stack:
        comp = stack.pop()
        yield comp
        try:
            for i in range(comp.getChildCount()):
                stack.append(comp.getChild(i))
        except Exception:
            pass


def _adjust_stability(rocket, target_stability_cal: float, body_diam: float):
    """
    Crudely shifts CG toward target stability by scaling payload mass.
    CP is assumed fixed (geometry-determined). We move CG forward (add mass
    to nose payload) to increase stability, or reduce it to decrease.
    This is a first-order approximation sufficient for PINN training diversity.
    """
    try:
        from net.sf.openrocket.masscalc import BasicMassCalculator, MassCalcType
        from net.sf.openrocket.aerodynamics import BarrowmanCalculator, FlightConditions

        config = rocket.getDefaultConfiguration()
        mass_calc = BasicMassCalculator()
        aero_calc = BarrowmanCalculator()

        cg = mass_calc.getCG(rocket, MassCalcType.LAUNCH_MASS, config)
        conditions = FlightConditions(config)
        conditions.setMach(0.3)
        conditions.setAOA(0.0)
        warnings = aero_calc.getWarningSet() if hasattr(aero_calc, 'getWarningSet') else None
        cp = aero_calc.getCP(config, conditions, None)

        rocket_length = rocket.getLength()
        diam          = float(body_diam)
        if diam < 1e-6:
            return

        current_stab = (float(cp.x) - float(cg.x)) / diam
        delta_stab   = target_stability_cal - current_stab

        # Find the payload mass component and adjust
        for comp in _iter_components(rocket):
            if "MassComponent" in str(type(comp).__name__):
                current_mass = float(comp.getComponentMass())
                # Approximate: each 0.01 kg shift ~= 0.05 caliber CG movement
                adjustment = delta_stab * 0.01 / 0.05
                new_mass = max(0.005, current_mass + adjustment)
                comp.setComponentMass(float(new_mass))
                break
    except Exception:
        pass  # Non-fatal; geometry-driven stability still varies naturally


def _extract_branch_data(branch, design_params: dict, env_params: dict, idx: int) -> dict:
    """Extract scalar summary statistics from a simulated flight branch."""
    import jpype.imports
    from net.sf.openrocket.simulation import FlightDataType as FDT

    def _safe_max(data_type):
        try:
            data = branch.get(data_type)
            return float(max(data)) if data else float("nan")
        except Exception:
            return float("nan")

    def _safe_last(data_type):
        try:
            data = branch.get(data_type)
            return float(data[-1]) if data else float("nan")
        except Exception:
            return float("nan")

    def _safe_first(data_type):
        try:
            data = branch.get(data_type)
            return float(data[0]) if data else float("nan")
        except Exception:
            return float("nan")

    # Time-series summary
    apogee_m          = _safe_max(FDT.TYPE_ALTITUDE)
    max_velocity_ms   = _safe_max(FDT.TYPE_VELOCITY_TOTAL)
    max_accel_ms2     = _safe_max(FDT.TYPE_ACCELERATION_TOTAL)
    max_mach          = _safe_max(FDT.TYPE_MACH_NUMBER)
    max_drag_n        = _safe_max(FDT.TYPE_DRAG_FORCE)
    max_thrust_n      = _safe_max(FDT.TYPE_THRUST_FORCE)
    flight_time_s     = _safe_last(FDT.TYPE_TIME)
    landing_range_m   = _safe_last(FDT.TYPE_POSITION_XY)
    max_stability_cal = _safe_max(FDT.TYPE_STABILITY)
    min_stability_cal = _safe_max(FDT.TYPE_STABILITY)   # we'll fix below
    burnout_alt_m     = float("nan")
    burnout_vel_ms    = float("nan")

    # Burnout: find index where thrust drops to 0
    try:
        thrust_list = list(branch.get(FDT.TYPE_THRUST_FORCE))
        alt_list    = list(branch.get(FDT.TYPE_ALTITUDE))
        vel_list    = list(branch.get(FDT.TYPE_VELOCITY_TOTAL))
        for i, t in enumerate(thrust_list):
            if i > 0 and float(t) < 0.01 and float(thrust_list[i-1]) >= 0.01:
                burnout_alt_m  = float(alt_list[i]) if i < len(alt_list) else float("nan")
                burnout_vel_ms = float(vel_list[i]) if i < len(vel_list) else float("nan")
                break
    except Exception:
        pass

    # Min stability
    try:
        stab_list = list(branch.get(FDT.TYPE_STABILITY))
        min_stability_cal = float(min(stab_list)) if stab_list else float("nan")
        max_stability_cal = float(max(stab_list)) if stab_list else float("nan")
    except Exception:
        pass

    result = {
        "sim_index"         : idx,
        # Design params (injected)
        **design_params,
        # Environmental / launch params
        **env_params,
        # Simulation outputs
        "apogee_m"          : round(apogee_m, 2),
        "max_velocity_ms"   : round(max_velocity_ms, 3),
        "max_acceleration_ms2": round(max_accel_ms2, 3),
        "max_mach"          : round(max_mach, 4),
        "max_drag_n"        : round(max_drag_n, 3),
        "max_thrust_n"      : round(max_thrust_n, 3),
        "flight_time_s"     : round(flight_time_s, 3),
        "landing_range_m"   : round(landing_range_m, 2),
        "burnout_altitude_m": round(burnout_alt_m, 2),
        "burnout_velocity_ms": round(burnout_vel_ms, 3),
        "max_stability_cal" : round(max_stability_cal, 3),
        "min_stability_cal" : round(min_stability_cal, 3),
    }
    return result


# ===================================================================
#  SECTION 5 -- CSV Writer
# ===================================================================

def open_csv_writer(path: str):
    """Open a CSV file and return (file_handle, DictWriter) -- writes header immediately."""
    # Build a representative fieldname set by running a dummy dict
    fieldnames = [
        "sim_index",
        # Design
        "body_diameter_m", "body_length_m", "body_calibers",
        "nose_shape", "nose_length_m",
        "num_fins", "fin_type", "fin_root_m", "fin_tip_m",
        "fin_span_m", "fin_sweep_m", "fin_thickness_m",
        "has_transition", "trans_length_m", "trans_fore_diam_m", "trans_aft_diam_m",
        "has_launch_lug", "chute_diameter_m", "payload_mass_kg", "motor_code",
        # Environment
        "wind_speed_ms", "wind_dir_deg", "launch_angle_deg", "launch_dir_deg",
        "target_stability", "launch_lat_deg", "launch_lon_deg",
        "temperature_k", "pressure_pa",
        # Outputs
        "apogee_m", "max_velocity_ms", "max_acceleration_ms2", "max_mach",
        "max_drag_n", "max_thrust_n", "flight_time_s", "landing_range_m",
        "burnout_altitude_m", "burnout_velocity_ms",
        "max_stability_cal", "min_stability_cal",
    ]
    fh = open(path, "w", newline="", encoding="utf-8")
    writer = csv.DictWriter(fh, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    return fh, writer


# ===================================================================
#  SECTION 6 -- Main orchestration loop
# ===================================================================

def main():
    print("=" * 65)
    print("  OpenRocket PINN Data Generator")
    print(f"  Target simulations : {NUM_SIMULATIONS}")
    print(f"  Output CSV         : {OUTPUT_CSV}")
    print(f"  Random seed        : {RANDOM_SEED}")
    print(f"  OpenRocket JAR     : {OPENROCKET_JAR}")
    print("=" * 65)

    # 1. Start JVM + OpenRocket
    start_jvm_and_openrocket()

    # 2. Seed RNG
    master_rng = random.Random(RANDOM_SEED)

    # 3. Instantiate builder and runner
    builder = RocketBuilder(master_rng)
    runner  = SimulationRunner(master_rng)

    # 4. Open CSV
    fh, writer = open_csv_writer(OUTPUT_CSV)

    # 5. Main loop
    completed    = 0
    failed       = 0
    start_time   = time.perf_counter()

    print("\n" + "-" * 65)
    print(f"  Starting {NUM_SIMULATIONS} randomised flight simulations...")
    print("-" * 65 + "\n")

    for attempt in range(1, NUM_SIMULATIONS * 3):   # allow retries (up to 3x attempts)
        if completed >= NUM_SIMULATIONS:
            break

        sim_number = completed + 1

        try:
            # Build a fresh randomised rocket
            rocket, motor_code, design_params = builder.build()

            # Run the simulation
            result = runner.run(rocket, motor_code, design_params, sim_number)

            if result is None:
                failed += 1
                print(f"  [!]  Flight {sim_number:>4} SKIPPED (motor/build issue) -- retrying...")
                continue

            # Write to CSV
            writer.writerow(result)
            fh.flush()
            completed += 1

            elapsed      = time.perf_counter() - start_time
            rate         = completed / elapsed if elapsed > 0 else 0
            eta_s        = (NUM_SIMULATIONS - completed) / rate if rate > 0 else 0
            eta_str      = time.strftime("%H:%M:%S", time.gmtime(eta_s))

            # -- Progress line printed to console ----------------------
            print(
                f"  [OK] Flight {completed:>4}/{NUM_SIMULATIONS}  |  "
                f"Motor: {motor_code:<28}  |  "
                f"Apogee: {result['apogee_m']:>8.1f} m  |  "
                f"Mach: {result['max_mach']:.3f}  |  "
                f"ETA: {eta_str}"
            )

        except KeyboardInterrupt:
            log.info("\nInterrupted by user - saving progress...")
            break
        except Exception as exc:
            failed += 1
            log.warning(f"Unexpected error on attempt {attempt}: {exc}")
            log.debug(traceback.format_exc())

    # 6. Close file
    fh.close()

    # 7. Summary
    total_time = time.perf_counter() - start_time
    print("\n" + "=" * 65)
    print("  [DONE] COMPLETE")
    print(f"  Simulations completed : {completed}")
    print(f"  Simulations failed    : {failed}")
    print(f"  Total time            : {time.strftime('%H:%M:%S', time.gmtime(total_time))}")
    print(f"  Output saved to       : {Path(OUTPUT_CSV).resolve()}")
    print("=" * 65 + "\n")

    # 8. Shut down JVM
    try:
        import jpype
        if jpype.isJVMStarted():
            jpype.shutdownJVM()
    except Exception:
        pass


if __name__ == "__main__":
    main()
