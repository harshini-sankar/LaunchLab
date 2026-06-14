#!/usr/bin/env python3
"""
OpenRocket Automated Batch Flight Simulation
=============================================
Runs 3000 randomized flight simulations using OpenRocket's simulation engine
and exports results to CSV for Physics-Informed Neural Network (PINN) training.

Randomized Parameters:
    - Rocket type (nose cone shape, body dimensions, fin configuration)
    - Motor selection (from OpenRocket's motor database)
    - Wind speed and direction
    - Launch rod angle
    - All major rocket components (nose cone, body tube, fins, inner tube, parachute)
    - Stability number (via component positioning and ballast mass)

All other simulation parameters are left at OpenRocket defaults.

Requirements:
    pip install orhelper jpype1 numpy

    You also need the OpenRocket JAR file. Download from:
        https://openrocket.info/downloads.html

    Set the environment variable before running:
        export OPENROCKET_JAR=/path/to/OpenRocket-15.03.jar

    Or pass it as a command-line argument:
        python openrocket_batch_sim.py --jar /path/to/OpenRocket-15.03.jar

Usage:
    python openrocket_batch_sim.py
    python openrocket_batch_sim.py --num-flights 3000 --output flight_data.csv
    python openrocket_batch_sim.py --jar /path/to/OpenRocket-15.03.jar --num-flights 100
"""

import os
import sys
import csv
import math
import time
import random
import argparse
import traceback
from datetime import datetime

# ─── Dependency Check ────────────────────────────────────────────────────────

try:
    import numpy as np
except ImportError:
    print("ERROR: numpy is required. Install with: pip install numpy")
    sys.exit(1)

try:
    import orhelper
    from orhelper import FlightDataType, FlightEvent
except ImportError:
    print("ERROR: orhelper is required. Install with: pip install orhelper")
    sys.exit(1)

try:
    import jpype
    from jpype.types import JDouble, JInt
except ImportError:
    print("ERROR: jpype1 is required. Install with: pip install jpype1")
    sys.exit(1)


# ─── Constants ───────────────────────────────────────────────────────────────

# Nose cone shape options (maps to OpenRocket's Transition.Shape enum)
NOSE_SHAPES = [
    "CONICAL",
    "OGIVE",
    "ELLIPSOID",
    "POWER",
    "PARABOLIC",
    "HAACK",
]

# Fin cross-section options
FIN_CROSS_SECTIONS = [
    "SQUARE",
    "ROUNDED",
    "AIRFOIL",
    "DOUBLE_WEDGE",
]

# Material choices for simulation variety (density in kg/m^3)
MATERIAL_OPTIONS = {
    "cardboard":     {"density": 690,  "name": "Cardboard"},
    "fiberglass":    {"density": 1850, "name": "Fiberglass"},
    "carbon_fiber":  {"density": 1550, "name": "Carbon fiber"},
    "balsa":         {"density": 160,  "name": "Balsa"},
    "plywood":       {"density": 630,  "name": "Plywood (birch)"},
    "kraft_phenolic": {"density": 950, "name": "Kraft phenolic"},
    "blue_tube":     {"density": 1300, "name": "Blue Tube"},
    "pla":           {"density": 1240, "name": "PLA"},
}

# Rocket class categories with parameter ranges (all dimensions in METERS)
ROCKET_CLASSES = {
    "micro": {
        "body_diameter_range": (0.013, 0.018),      # 13-18mm
        "body_length_range": (0.10, 0.25),           # 100-250mm
        "nose_length_ratio": (2.0, 4.0),             # nose length / diameter
        "fin_count_range": (3, 4),
        "motor_diameter_mm": 13,
        "motor_classes": ["1/4A", "1/2A", "A"],
    },
    "small": {
        "body_diameter_range": (0.018, 0.029),       # 18-29mm
        "body_length_range": (0.20, 0.45),           # 200-450mm
        "nose_length_ratio": (2.5, 5.0),
        "fin_count_range": (3, 4),
        "motor_diameter_mm": 18,
        "motor_classes": ["A", "B", "C"],
    },
    "medium": {
        "body_diameter_range": (0.029, 0.041),       # 29-41mm
        "body_length_range": (0.35, 0.70),           # 350-700mm
        "nose_length_ratio": (3.0, 6.0),
        "fin_count_range": (3, 4),
        "motor_diameter_mm": 24,
        "motor_classes": ["B", "C", "D"],
    },
    "large": {
        "body_diameter_range": (0.038, 0.054),       # 38-54mm
        "body_length_range": (0.50, 1.00),           # 500-1000mm
        "nose_length_ratio": (3.0, 6.0),
        "fin_count_range": (3, 5),
        "motor_diameter_mm": 29,
        "motor_classes": ["C", "D", "E", "F"],
    },
    "high_power": {
        "body_diameter_range": (0.054, 0.076),       # 54-76mm
        "body_length_range": (0.80, 1.50),           # 800-1500mm
        "nose_length_ratio": (3.0, 7.0),
        "fin_count_range": (3, 4),
        "motor_diameter_mm": 38,
        "motor_classes": ["E", "F", "G"],
    },
}


# ─── CSV Column Definitions ─────────────────────────────────────────────────

CSV_COLUMNS = [
    # Flight ID
    "flight_number",
    "timestamp",

    # Rocket class / type
    "rocket_class",

    # Nose cone parameters
    "nose_shape",
    "nose_length_m",
    "nose_base_diameter_m",
    "nose_thickness_m",
    "nose_material",

    # Body tube parameters
    "body_length_m",
    "body_outer_diameter_m",
    "body_inner_diameter_m",
    "body_thickness_m",
    "body_material",

    # Fin parameters
    "fin_count",
    "fin_root_chord_m",
    "fin_tip_chord_m",
    "fin_span_m",
    "fin_sweep_length_m",
    "fin_thickness_m",
    "fin_cant_angle_deg",
    "fin_material",

    # Inner tube / motor mount parameters
    "inner_tube_length_m",
    "inner_tube_outer_diameter_m",
    "inner_tube_inner_diameter_m",
    "inner_tube_material",

    # Parachute parameters
    "parachute_diameter_m",
    "parachute_cd",
    "parachute_deploy_delay_s",

    # Ballast mass for stability tuning (kg)
    "ballast_mass_kg",
    "ballast_position_from_nose_m",

    # Motor parameters
    "motor_designation",
    "motor_manufacturer",
    "motor_diameter_mm",
    "motor_length_mm",
    "motor_total_impulse_ns",
    "motor_avg_thrust_n",
    "motor_peak_thrust_n",
    "motor_burn_time_s",
    "motor_propellant_mass_kg",
    "motor_total_mass_kg",
    "motor_delay_s",

    # Environmental parameters
    "wind_speed_ms",
    "wind_direction_deg",
    "launch_rod_angle_deg",
    "launch_rod_length_m",
    "launch_latitude_deg",
    "launch_altitude_m",

    # Stability (computed from the rocket configuration)
    "stability_margin_cal",
    "cp_from_nose_m",
    "cg_from_nose_m",

    # Dry mass of rocket (without motor)
    "rocket_dry_mass_kg",
    "rocket_wet_mass_kg",

    # ─── Simulation Results ──────────────────────────────────────────────
    "max_altitude_m",
    "max_velocity_ms",
    "max_acceleration_ms2",
    "max_mach",
    "flight_time_s",
    "time_to_apogee_s",
    "ground_hit_velocity_ms",
    "lateral_distance_m",
    "landing_latitude_deg",
    "landing_longitude_deg",
    "optimum_delay_s",
    "simulation_status",
    "simulation_warnings",
]


# ─── Java Class Cache ───────────────────────────────────────────────────────

class JavaClasses:
    """Lazy-loaded Java class references from OpenRocket JAR."""

    def __init__(self):
        self._loaded = False

    def load(self):
        """Load all required Java classes. Must be called after JVM is started."""
        if self._loaded:
            return
        JClass = jpype.JClass

        # Core document classes
        self.OpenRocketDocument = JClass("net.sf.openrocket.document.OpenRocketDocument")
        self.Simulation = JClass("net.sf.openrocket.document.Simulation")
        self.SimulationOptions = JClass("net.sf.openrocket.simulation.SimulationOptions")

        # Rocket component classes
        self.Rocket = JClass("net.sf.openrocket.rocketcomponent.Rocket")
        self.AxialStage = JClass("net.sf.openrocket.rocketcomponent.AxialStage")
        self.BodyTube = JClass("net.sf.openrocket.rocketcomponent.BodyTube")
        self.NoseCone = JClass("net.sf.openrocket.rocketcomponent.NoseCone")
        self.TrapezoidFinSet = JClass("net.sf.openrocket.rocketcomponent.TrapezoidFinSet")
        self.InnerTube = JClass("net.sf.openrocket.rocketcomponent.InnerTube")
        self.Parachute = JClass("net.sf.openrocket.rocketcomponent.Parachute")
        self.MassComponent = JClass("net.sf.openrocket.rocketcomponent.MassComponent")
        self.CenteringRing = JClass("net.sf.openrocket.rocketcomponent.CenteringRing")
        self.EngineBlock = JClass("net.sf.openrocket.rocketcomponent.EngineBlock")

        # Nose cone shape enum
        self.TransitionShape = JClass("net.sf.openrocket.rocketcomponent.Transition$Shape")

        # Motor classes
        self.ThrustCurveMotor = JClass("net.sf.openrocket.motor.ThrustCurveMotor")

        # Material
        self.Material = JClass("net.sf.openrocket.material.Material")

        # Aerodynamics
        self.BarrowmanCalculator = JClass("net.sf.openrocket.aerodynamics.BarrowmanCalculator")
        self.FlightConditions = JClass("net.sf.openrocket.aerodynamics.FlightConditions")
        self.FlightConfiguration = JClass("net.sf.openrocket.rocketcomponent.FlightConfiguration")
        self.WarningSet = JClass("net.sf.openrocket.aerodynamics.WarningSet")

        # Position
        self.AxialMethod = JClass("net.sf.openrocket.rocketcomponent.position.AxialMethod")

        self._loaded = True


JC = JavaClasses()


# ─── Helper Functions ────────────────────────────────────────────────────────

def get_nose_shape(shape_name):
    """Convert shape name string to OpenRocket Transition.Shape enum value."""
    shape_map = {
        "CONICAL":   JC.TransitionShape.CONICAL,
        "OGIVE":     JC.TransitionShape.OGIVE,
        "ELLIPSOID": JC.TransitionShape.ELLIPSOID,
        "POWER":     JC.TransitionShape.POWER,
        "PARABOLIC": JC.TransitionShape.PARABOLIC,
        "HAACK":     JC.TransitionShape.HAACK,
    }
    return shape_map.get(shape_name, JC.TransitionShape.OGIVE)


def create_bulk_material(name, density_kg_m3):
    """Create an OpenRocket bulk material with the given density."""
    return JC.Material.newMaterial(
        JC.Material.Type.BULK,
        name,
        JDouble(density_kg_m3),
        True  # user-defined
    )


def create_surface_material(name, density_kg_m2):
    """Create an OpenRocket surface material (for parachutes)."""
    return JC.Material.newMaterial(
        JC.Material.Type.SURFACE,
        name,
        JDouble(density_kg_m2),
        True
    )


def random_from_range(low, high):
    """Return a random float uniformly distributed between low and high."""
    return random.uniform(low, high)


def pick_random_motor(orh, instance, motor_diameter_mm, motor_classes):
    """
    Pick a random motor from OpenRocket's motor database that matches
    the given diameter and class constraints.

    Returns the motor object and its metadata dict, or (None, None) if no match.
    """
    try:
        motor_list = instance.getMotorDatabase().getMotors()
        candidates = []

        for motor in motor_list:
            try:
                diam_mm = round(motor.getDiameter() * 1000, 1)
                designation = str(motor.getDesignation())

                # Check diameter match (within 1mm tolerance)
                if abs(diam_mm - motor_diameter_mm) > 1.0:
                    continue

                # Check motor class (first character(s) of designation before the digit)
                motor_class = ""
                for ch in designation:
                    if ch.isdigit():
                        break
                    motor_class += ch
                motor_class = motor_class.strip()

                if motor_class not in motor_classes:
                    continue

                # Extract motor metadata
                meta = {
                    "designation": designation,
                    "manufacturer": str(motor.getManufacturer().getDisplayName()),
                    "diameter_mm": diam_mm,
                    "length_mm": round(motor.getLength() * 1000, 1),
                    "total_impulse_ns": round(float(motor.getTotalImpulseEstimate()), 2),
                    "avg_thrust_n": round(float(motor.getAverageThrustEstimate()), 2),
                    "peak_thrust_n": round(float(motor.getMaxThrustEstimate()), 2),
                    "burn_time_s": round(float(motor.getBurnTimeEstimate()), 2),
                    "propellant_mass_kg": round(float(motor.getLaunchCG().weight) - float(motor.getEmptyCG().weight), 4),
                    "total_mass_kg": round(float(motor.getLaunchCG().weight), 4),
                    "motor_object": motor,
                }

                # Get available delay times
                delays = motor.getStandardDelays()
                if delays is not None and len(delays) > 0:
                    delay_list = [float(d) for d in delays if float(d) >= 0]
                    if delay_list:
                        meta["delay_s"] = random.choice(delay_list)
                    else:
                        meta["delay_s"] = 5.0
                else:
                    meta["delay_s"] = 5.0

                candidates.append(meta)
            except Exception:
                continue

        if not candidates:
            return None, None

        chosen = random.choice(candidates)
        return chosen["motor_object"], chosen

    except Exception as e:
        print(f"    WARNING: Motor selection error: {e}")
        return None, None


def compute_stability(rocket, instance):
    """
    Compute the stability margin (in calibers) for the given rocket.
    Returns (stability_cal, cp_m, cg_m) or (None, None, None) on error.
    """
    try:
        config = rocket.getSelectedConfiguration()
        calc = JC.BarrowmanCalculator()
        conditions = JC.FlightConditions(config)
        warnings = JC.WarningSet()

        cp = calc.getCP(config, conditions, warnings)
        cg = calc.getCG(config)

        cp_m = float(cp.x)
        cg_m = float(cg.x)

        # Get reference diameter for caliber calculation
        ref_length = float(config.getReferenceLength())
        if ref_length > 0:
            stability_cal = (cp_m - cg_m) / ref_length
        else:
            stability_cal = 0.0

        return stability_cal, cp_m, cg_m
    except Exception as e:
        print(f"    WARNING: Stability calculation error: {e}")
        return None, None, None


# ─── Rocket Builder ──────────────────────────────────────────────────────────

def build_random_rocket(instance, flight_number):
    """
    Build a complete randomized rocket and return the document, rocket object,
    and a dict of all randomized parameters.

    Returns: (doc, rocket, params_dict)
    """
    params = {}

    # ── Pick rocket class ────────────────────────────────────────────────
    rocket_class_name = random.choice(list(ROCKET_CLASSES.keys()))
    rc = ROCKET_CLASSES[rocket_class_name]
    params["rocket_class"] = rocket_class_name

    # ── Randomize dimensions ─────────────────────────────────────────────
    body_diameter = random_from_range(*rc["body_diameter_range"])
    body_radius = body_diameter / 2.0
    body_length = random_from_range(*rc["body_length_range"])
    body_thickness = body_diameter * random_from_range(0.015, 0.05)  # 1.5-5% of diameter

    nose_length_ratio = random_from_range(*rc["nose_length_ratio"])
    nose_length = body_diameter * nose_length_ratio
    nose_thickness = body_thickness * random_from_range(0.8, 1.2)

    fin_count = random.randint(*rc["fin_count_range"])
    fin_root_chord = body_length * random_from_range(0.15, 0.35)
    fin_tip_chord = fin_root_chord * random_from_range(0.2, 0.7)
    fin_span = body_diameter * random_from_range(1.0, 2.5)
    fin_sweep = fin_root_chord * random_from_range(0.1, 0.6)
    fin_thickness = random_from_range(0.001, 0.003)  # 1-3mm
    fin_cant_angle = random_from_range(0, 3.0)  # 0-3 degrees

    inner_tube_diameter = rc["motor_diameter_mm"] / 1000.0  # Convert to meters
    inner_tube_thickness = 0.001  # 1mm wall
    inner_tube_length = body_length * random_from_range(0.15, 0.35)

    parachute_diameter = body_diameter * random_from_range(8, 20)
    parachute_cd = random_from_range(0.7, 0.9)
    parachute_deploy_delay = random_from_range(0, 2.0)

    # Ballast for stability tuning
    target_stability = random_from_range(1.0, 3.0)  # Target 1-3 calibers
    ballast_mass = random_from_range(0.0, 0.02)  # 0-20 grams
    ballast_position = nose_length * random_from_range(0.3, 0.8)

    # Pick materials
    body_mat_key = random.choice(list(MATERIAL_OPTIONS.keys()))
    nose_mat_key = random.choice(list(MATERIAL_OPTIONS.keys()))
    fin_mat_key = random.choice(["balsa", "plywood", "fiberglass", "carbon_fiber", "pla"])
    inner_tube_mat_key = random.choice(["cardboard", "kraft_phenolic", "blue_tube", "fiberglass"])

    nose_shape_name = random.choice(NOSE_SHAPES)

    # ── Store all parameters ─────────────────────────────────────────────
    params["nose_shape"] = nose_shape_name
    params["nose_length_m"] = round(nose_length, 5)
    params["nose_base_diameter_m"] = round(body_diameter, 5)
    params["nose_thickness_m"] = round(nose_thickness, 5)
    params["nose_material"] = MATERIAL_OPTIONS[nose_mat_key]["name"]

    params["body_length_m"] = round(body_length, 5)
    params["body_outer_diameter_m"] = round(body_diameter, 5)
    params["body_inner_diameter_m"] = round(body_diameter - 2 * body_thickness, 5)
    params["body_thickness_m"] = round(body_thickness, 5)
    params["body_material"] = MATERIAL_OPTIONS[body_mat_key]["name"]

    params["fin_count"] = fin_count
    params["fin_root_chord_m"] = round(fin_root_chord, 5)
    params["fin_tip_chord_m"] = round(fin_tip_chord, 5)
    params["fin_span_m"] = round(fin_span, 5)
    params["fin_sweep_length_m"] = round(fin_sweep, 5)
    params["fin_thickness_m"] = round(fin_thickness, 5)
    params["fin_cant_angle_deg"] = round(fin_cant_angle, 3)
    params["fin_material"] = MATERIAL_OPTIONS[fin_mat_key]["name"]

    params["inner_tube_length_m"] = round(inner_tube_length, 5)
    params["inner_tube_outer_diameter_m"] = round(inner_tube_diameter, 5)
    params["inner_tube_inner_diameter_m"] = round(inner_tube_diameter - 2 * inner_tube_thickness, 5)
    params["inner_tube_material"] = MATERIAL_OPTIONS[inner_tube_mat_key]["name"]

    params["parachute_diameter_m"] = round(parachute_diameter, 4)
    params["parachute_cd"] = round(parachute_cd, 3)
    params["parachute_deploy_delay_s"] = round(parachute_deploy_delay, 2)

    params["ballast_mass_kg"] = round(ballast_mass, 5)
    params["ballast_position_from_nose_m"] = round(ballast_position, 5)

    # ── Build the rocket in OpenRocket ───────────────────────────────────
    rocket = JC.Rocket()
    rocket.setName(f"PINN_Rocket_{flight_number}")

    stage = JC.AxialStage()
    stage.setName("Sustainer")
    rocket.addChild(stage)

    # Nose cone
    nose = JC.NoseCone()
    nose.setType(get_nose_shape(nose_shape_name))
    nose.setLength(JDouble(nose_length))
    nose.setAftRadius(JDouble(body_radius))
    nose.setThickness(JDouble(nose_thickness))
    nose.setAftShoulderLength(JDouble(body_diameter * 0.5))
    nose.setAftShoulderRadius(JDouble(body_radius - body_thickness))
    nose.setAftShoulderThickness(JDouble(nose_thickness))
    nose.setMaterial(create_bulk_material(
        MATERIAL_OPTIONS[nose_mat_key]["name"],
        MATERIAL_OPTIONS[nose_mat_key]["density"]
    ))
    nose.setName("Nose Cone")
    stage.addChild(nose)

    # Parachute (inside nose cone shoulder area)
    parachute = JC.Parachute()
    parachute.setDiameter(JDouble(parachute_diameter))
    parachute.setCD(JDouble(parachute_cd))
    parachute.setDeployDelay(JDouble(parachute_deploy_delay))
    parachute.setMaterial(create_surface_material("Ripstop nylon", 0.067))
    parachute.setName("Parachute")
    nose.addChild(parachute)

    # Body tube
    body = JC.BodyTube()
    body.setLength(JDouble(body_length))
    body.setOuterRadius(JDouble(body_radius))
    body.setThickness(JDouble(body_thickness))
    body.setOuterRadiusAutomatic(False)
    body.setMaterial(create_bulk_material(
        MATERIAL_OPTIONS[body_mat_key]["name"],
        MATERIAL_OPTIONS[body_mat_key]["density"]
    ))
    body.setName("Body Tube")
    stage.addChild(body)

    # Fins (trapezoidal)
    fins = JC.TrapezoidFinSet()
    fins.setFinCount(JInt(fin_count))
    fins.setRootChord(JDouble(fin_root_chord))
    fins.setTipChord(JDouble(fin_tip_chord))
    fins.setHeight(JDouble(fin_span))
    fins.setSweep(JDouble(fin_sweep))
    fins.setThickness(JDouble(fin_thickness))
    fins.setCantAngle(JDouble(math.radians(fin_cant_angle)))
    fins.setMaterial(create_bulk_material(
        MATERIAL_OPTIONS[fin_mat_key]["name"],
        MATERIAL_OPTIONS[fin_mat_key]["density"]
    ))
    # Position fins at aft end of body tube
    fins.setAxialMethod(JC.AxialMethod.BOTTOM)
    fins.setAxialOffset(JDouble(0.0))
    fins.setName("Fin Set")
    body.addChild(fins)

    # Inner tube (motor mount)
    inner_tube = JC.InnerTube()
    inner_tube.setLength(JDouble(inner_tube_length))
    inner_tube.setOuterRadius(JDouble(inner_tube_diameter / 2.0))
    inner_tube.setThickness(JDouble(inner_tube_thickness))
    inner_tube.setMotorMount(True)
    inner_tube.setMaterial(create_bulk_material(
        MATERIAL_OPTIONS[inner_tube_mat_key]["name"],
        MATERIAL_OPTIONS[inner_tube_mat_key]["density"]
    ))
    # Position at aft end of body tube
    inner_tube.setAxialMethod(JC.AxialMethod.BOTTOM)
    inner_tube.setAxialOffset(JDouble(0.0))
    inner_tube.setName("Motor Mount")
    body.addChild(inner_tube)

    # Centering rings (top and bottom of motor mount)
    for i, offset_frac in enumerate([0.0, 0.9]):
        ring = JC.CenteringRing()
        ring.setOuterRadius(JDouble(body_radius - body_thickness))
        ring.setInnerRadius(JDouble(inner_tube_diameter / 2.0 + inner_tube_thickness))
        ring.setLength(JDouble(0.003))  # 3mm thick
        ring.setMaterial(create_bulk_material("Plywood (birch)", 630))
        ring.setAxialMethod(JC.AxialMethod.TOP)
        ring.setAxialOffset(JDouble(inner_tube_length * offset_frac))
        ring.setName(f"Centering Ring {i + 1}")
        inner_tube.addChild(ring)

    # Ballast mass (for stability tuning)
    if ballast_mass > 0.001:
        ballast = JC.MassComponent()
        ballast.setComponentMass(JDouble(ballast_mass))
        ballast.setLength(JDouble(0.01))  # 10mm length
        ballast.setRadialPosition(JDouble(0.0))
        ballast.setName("Ballast")
        # Add to nose cone for forward CG adjustment
        nose.addChild(ballast)

    # ── Create document ──────────────────────────────────────────────────
    doc = JC.OpenRocketDocument(rocket)

    return doc, rocket, params


# ─── Simulation Runner ───────────────────────────────────────────────────────

def run_single_simulation(orh, instance, doc, rocket, params, flight_number):
    """
    Set up simulation parameters, assign motor, run the simulation,
    and return a complete results dict.

    Returns: dict with all CSV columns populated, or None on failure.
    """
    result = {col: "" for col in CSV_COLUMNS}
    result["flight_number"] = flight_number
    result["timestamp"] = datetime.now().isoformat()
    result.update(params)

    rc = ROCKET_CLASSES[params["rocket_class"]]

    # ── Select motor ─────────────────────────────────────────────────────
    motor_obj, motor_meta = pick_random_motor(
        orh, instance,
        motor_diameter_mm=rc["motor_diameter_mm"],
        motor_classes=rc["motor_classes"]
    )

    if motor_obj is None:
        result["simulation_status"] = "NO_MOTOR_FOUND"
        result["simulation_warnings"] = f"No motor found for {rc['motor_diameter_mm']}mm, classes {rc['motor_classes']}"
        return result

    # Store motor params
    result["motor_designation"] = motor_meta["designation"]
    result["motor_manufacturer"] = motor_meta["manufacturer"]
    result["motor_diameter_mm"] = motor_meta["diameter_mm"]
    result["motor_length_mm"] = motor_meta["length_mm"]
    result["motor_total_impulse_ns"] = motor_meta["total_impulse_ns"]
    result["motor_avg_thrust_n"] = motor_meta["avg_thrust_n"]
    result["motor_peak_thrust_n"] = motor_meta["peak_thrust_n"]
    result["motor_burn_time_s"] = motor_meta["burn_time_s"]
    result["motor_propellant_mass_kg"] = motor_meta["propellant_mass_kg"]
    result["motor_total_mass_kg"] = motor_meta["total_mass_kg"]
    result["motor_delay_s"] = motor_meta["delay_s"]

    # ── Assign motor to inner tube ───────────────────────────────────────
    try:
        config = rocket.getSelectedConfiguration()
        config_id = config.getFlightConfigurationID()

        # Find the inner tube (motor mount)
        inner_tube = None
        stage = rocket.getChild(0)
        for i in range(stage.getChildCount()):
            child = stage.getChild(i)
            child_name = str(child.getName())
            if child_name == "Body Tube":
                for j in range(child.getChildCount()):
                    sub = child.getChild(j)
                    if str(sub.getName()) == "Motor Mount":
                        inner_tube = sub
                        break
            if inner_tube is not None:
                break

        if inner_tube is None:
            result["simulation_status"] = "NO_MOTOR_MOUNT"
            return result

        # Create motor configuration
        motor_config = inner_tube.getMotorConfig(config_id)
        motor_config.setMotor(motor_obj)
        motor_config.setEjectionDelay(JDouble(motor_meta["delay_s"]))

    except Exception as e:
        result["simulation_status"] = f"MOTOR_CONFIG_ERROR: {str(e)}"
        return result

    # ── Randomize environmental conditions ───────────────────────────────
    wind_speed = random_from_range(0, 15)         # 0-15 m/s
    wind_direction = random_from_range(0, 360)    # 0-360 degrees
    launch_angle = random_from_range(0, 15)       # 0-15 degrees from vertical
    launch_rod_length = random_from_range(0.5, 1.5)  # 0.5-1.5 meters
    launch_latitude = random_from_range(25, 50)   # Continental US range
    launch_altitude = random_from_range(0, 500)   # 0-500m ASL

    result["wind_speed_ms"] = round(wind_speed, 2)
    result["wind_direction_deg"] = round(wind_direction, 1)
    result["launch_rod_angle_deg"] = round(launch_angle, 2)
    result["launch_rod_length_m"] = round(launch_rod_length, 2)
    result["launch_latitude_deg"] = round(launch_latitude, 2)
    result["launch_altitude_m"] = round(launch_altitude, 1)

    # ── Create and configure simulation ──────────────────────────────────
    try:
        sim = JC.Simulation(doc, rocket)
        doc.addSimulation(sim)

        opts = sim.getOptions()
        opts.setWindSpeedAverage(JDouble(wind_speed))
        opts.setWindDirection(JDouble(math.radians(wind_direction)))
        opts.setLaunchRodAngle(JDouble(math.radians(launch_angle)))
        opts.setLaunchRodLength(JDouble(launch_rod_length))
        opts.setLaunchLatitude(JDouble(launch_latitude))
        opts.setLaunchAltitude(JDouble(launch_altitude))

    except Exception as e:
        result["simulation_status"] = f"SIM_SETUP_ERROR: {str(e)}"
        return result

    # ── Compute stability before flight ──────────────────────────────────
    stability_cal, cp_m, cg_m = compute_stability(rocket, instance)
    if stability_cal is not None:
        result["stability_margin_cal"] = round(stability_cal, 3)
        result["cp_from_nose_m"] = round(cp_m, 5)
        result["cg_from_nose_m"] = round(cg_m, 5)

    # ── Compute rocket mass ──────────────────────────────────────────────
    try:
        config = rocket.getSelectedConfiguration()
        cg_data = config.getRigidBody()
        dry_mass = float(cg_data.getMass()) if cg_data else 0.0
        wet_mass = dry_mass + motor_meta["total_mass_kg"]
        result["rocket_dry_mass_kg"] = round(dry_mass, 5)
        result["rocket_wet_mass_kg"] = round(wet_mass, 5)
    except Exception:
        result["rocket_dry_mass_kg"] = ""
        result["rocket_wet_mass_kg"] = ""

    # ── Run simulation ───────────────────────────────────────────────────
    try:
        orh.run_simulation(sim)
    except Exception as e:
        result["simulation_status"] = f"SIM_RUN_ERROR: {str(e)}"
        return result

    # ── Extract results ──────────────────────────────────────────────────
    try:
        # Time series data
        data = orh.get_timeseries(sim, [
            FlightDataType.TYPE_TIME,
            FlightDataType.TYPE_ALTITUDE,
            FlightDataType.TYPE_VELOCITY_TOTAL,
            FlightDataType.TYPE_ACCELERATION_TOTAL,
            FlightDataType.TYPE_MACH_NUMBER,
            FlightDataType.TYPE_POSITION_X,
            FlightDataType.TYPE_POSITION_Y,
            FlightDataType.TYPE_LATITUDE,
            FlightDataType.TYPE_LONGITUDE,
        ])

        times = data[FlightDataType.TYPE_TIME]
        altitudes = data[FlightDataType.TYPE_ALTITUDE]
        velocities = data[FlightDataType.TYPE_VELOCITY_TOTAL]
        accelerations = data[FlightDataType.TYPE_ACCELERATION_TOTAL]
        mach_numbers = data[FlightDataType.TYPE_MACH_NUMBER]
        pos_x = data[FlightDataType.TYPE_POSITION_X]
        pos_y = data[FlightDataType.TYPE_POSITION_Y]
        latitudes = data[FlightDataType.TYPE_LATITUDE]
        longitudes = data[FlightDataType.TYPE_LONGITUDE]

        # Max values
        result["max_altitude_m"] = round(max(altitudes), 2) if altitudes else 0
        result["max_velocity_ms"] = round(max(velocities), 2) if velocities else 0
        result["max_acceleration_ms2"] = round(max(accelerations), 2) if accelerations else 0
        result["max_mach"] = round(max(mach_numbers), 4) if mach_numbers else 0
        result["flight_time_s"] = round(times[-1], 2) if times else 0

        # Time to apogee (when altitude is maximum)
        if altitudes:
            apogee_idx = altitudes.index(max(altitudes))
            result["time_to_apogee_s"] = round(times[apogee_idx], 2)

        # Ground hit velocity (last velocity reading)
        if velocities:
            result["ground_hit_velocity_ms"] = round(velocities[-1], 2)

        # Lateral distance from launch pad
        if pos_x and pos_y:
            final_x = pos_x[-1]
            final_y = pos_y[-1]
            result["lateral_distance_m"] = round(math.sqrt(final_x**2 + final_y**2), 2)

        # Landing coordinates
        if latitudes and longitudes:
            result["landing_latitude_deg"] = round(latitudes[-1], 6)
            result["landing_longitude_deg"] = round(longitudes[-1], 6)

        # Optimum delay (time from burnout to apogee)
        events = orh.get_events(sim)
        burnout_time = None
        apogee_time = None
        for event_time, event_type in events:
            if event_type == FlightEvent.BURNOUT:
                burnout_time = event_time
            elif event_type == FlightEvent.APOGEE:
                apogee_time = event_time

        if burnout_time is not None and apogee_time is not None:
            result["optimum_delay_s"] = round(apogee_time - burnout_time, 2)

        # Collect simulation warnings
        sim_warnings = sim.getSimulationWarnings() if hasattr(sim, 'getSimulationWarnings') else None
        if sim_warnings:
            warning_list = [str(w) for w in sim_warnings]
            result["simulation_warnings"] = "; ".join(warning_list[:5])  # Limit to 5 warnings

        result["simulation_status"] = "SUCCESS"

    except Exception as e:
        result["simulation_status"] = f"DATA_EXTRACT_ERROR: {str(e)}"

    return result


# ─── Main ────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(
        description="Run batch OpenRocket simulations for PINN training data"
    )
    parser.add_argument(
        "--jar",
        type=str,
        default=os.environ.get("OPENROCKET_JAR", ""),
        help="Path to OpenRocket JAR file (or set OPENROCKET_JAR env var)"
    )
    parser.add_argument(
        "--num-flights",
        type=int,
        default=3000,
        help="Number of flights to simulate (default: 3000)"
    )
    parser.add_argument(
        "--output",
        type=str,
        default="flight_data.csv",
        help="Output CSV file path (default: flight_data.csv)"
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=None,
        help="Random seed for reproducibility"
    )
    args = parser.parse_args()

    # Validate JAR path
    jar_path = args.jar
    if not jar_path:
        print("ERROR: OpenRocket JAR path not specified.")
        print("  Set OPENROCKET_JAR environment variable or use --jar flag.")
        print("  Example: python openrocket_batch_sim.py --jar /path/to/OpenRocket-15.03.jar")
        sys.exit(1)

    if not os.path.isfile(jar_path):
        print(f"ERROR: JAR file not found: {jar_path}")
        sys.exit(1)

    # Set random seed if provided
    if args.seed is not None:
        random.seed(args.seed)
        np.random.seed(args.seed)
        print(f"Random seed set to: {args.seed}")

    num_flights = args.num_flights
    output_path = args.output

    print("=" * 70)
    print("  OpenRocket Batch Flight Simulation")
    print("=" * 70)
    print(f"  JAR:           {jar_path}")
    print(f"  Flights:       {num_flights}")
    print(f"  Output:        {output_path}")
    print(f"  Started:       {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print("=" * 70)
    print()

    # ── Initialize OpenRocket ────────────────────────────────────────────
    print("Initializing OpenRocket engine...")
    start_time = time.time()

    with orhelper.OpenRocketInstance(jar_path) as instance:
        orh = orhelper.Helper(instance)

        # Load Java classes
        JC.load()
        print(f"OpenRocket initialized in {time.time() - start_time:.1f}s")
        print()

        # ── Open CSV for writing ─────────────────────────────────────────
        successful = 0
        failed = 0
        results = []

        with open(output_path, "w", newline="", encoding="utf-8") as csvfile:
            writer = csv.DictWriter(csvfile, fieldnames=CSV_COLUMNS, extrasaction="ignore")
            writer.writeheader()

            # ── Run simulations ──────────────────────────────────────────
            for flight_num in range(1, num_flights + 1):
                flight_start = time.time()
                status = "UNKNOWN"

                try:
                    # Build rocket
                    doc, rocket, params = build_random_rocket(instance, flight_num)

                    # Run simulation
                    result = run_single_simulation(
                        orh, instance, doc, rocket, params, flight_num
                    )

                    if result is None:
                        status = "FAILED"
                        failed += 1
                    else:
                        status = result.get("simulation_status", "UNKNOWN")
                        writer.writerow(result)
                        csvfile.flush()  # Flush after each write for safety
                        results.append(result)

                        if status == "SUCCESS":
                            successful += 1
                        else:
                            failed += 1

                except Exception as e:
                    status = f"EXCEPTION: {str(e)}"
                    failed += 1
                    traceback.print_exc()

                elapsed = time.time() - flight_start
                total_elapsed = time.time() - start_time

                # ── Progress update ──────────────────────────────────────
                pct = (flight_num / num_flights) * 100
                eta_s = (total_elapsed / flight_num) * (num_flights - flight_num)
                eta_min = eta_s / 60

                if status == "SUCCESS":
                    alt = result.get("max_altitude_m", "?")
                    motor = result.get("motor_designation", "?")
                    rc_name = result.get("rocket_class", "?")
                    print(
                        f"  [{flight_num:>4}/{num_flights}] "
                        f"COMPLETED  |  {rc_name:<11} | Motor: {motor:<12} | "
                        f"Alt: {alt:>8} m  |  {elapsed:.1f}s  |  "
                        f"{pct:.1f}%  ETA: {eta_min:.1f}min"
                    )
                else:
                    print(
                        f"  [{flight_num:>4}/{num_flights}] "
                        f"FAILED     |  {status[:50]:<50}  |  "
                        f"{pct:.1f}%  ETA: {eta_min:.1f}min"
                    )

        # ── Summary ──────────────────────────────────────────────────────
        total_time = time.time() - start_time
        print()
        print("=" * 70)
        print("  BATCH SIMULATION COMPLETE")
        print("=" * 70)
        print(f"  Total flights:       {num_flights}")
        print(f"  Successful:          {successful}")
        print(f"  Failed:              {failed}")
        print(f"  Success rate:        {(successful/num_flights*100):.1f}%")
        print(f"  Total time:          {total_time:.1f}s ({total_time/60:.1f} min)")
        print(f"  Avg time/flight:     {total_time/num_flights:.2f}s")
        print(f"  Output file:         {output_path}")
        print(f"  File size:           {os.path.getsize(output_path) / 1024:.1f} KB")
        print("=" * 70)

        if successful > 0:
            # Print quick stats about the successful flights
            alts = [r["max_altitude_m"] for r in results
                    if r.get("simulation_status") == "SUCCESS"
                    and isinstance(r.get("max_altitude_m"), (int, float))]
            if alts:
                print(f"\n  Altitude Statistics:")
                print(f"    Min:    {min(alts):.1f} m")
                print(f"    Max:    {max(alts):.1f} m")
                print(f"    Mean:   {sum(alts)/len(alts):.1f} m")
                print(f"    Median: {sorted(alts)[len(alts)//2]:.1f} m")

        print(f"\nData saved to: {os.path.abspath(output_path)}")
        print("Ready for PINN training!")


if __name__ == "__main__":
    main()
