from __future__ import annotations
import copy
import csv
import os
import random
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional

# Configuration: update these paths for your OpenRocket installation if necessary.
OPENROCKET_EXE = Path(r"C:\Program Files\OpenRocket\OpenRocket.exe")
OPENROCKET_JAR = Path(r"C:\Program Files\OpenRocket\jar\OpenRocket-24.12.jar")
JAVA_EXE = Path(r"C:\Program Files\Java\bin\java.exe")
TEMPLATE_ORK_PATH = Path("template.ork")
OUTPUT_DIR = Path("openrocket_runs")
COMBINED_CSV_PATH = Path("openrocket_dataset.csv")
NUM_FLIGHTS = 3000

# Motor names are examples; OpenRocket templates typically have a motor selection field that can accept these names.
MOTOR_CHOICES = [
    "A3-4T", "A10-3T", "A10-4T", "A10-5T", "B6-4", "B6-6", "C6-5", "C6-7",
    "D12-5", "D12-7", "E9-6", "E9-8", "F15-7", "F15-8", "F25-6", "G40-7",
]

ROCKET_TYPES = [
    "single-stage", "two-stage", "cluster", "glider", "boost-glider", "model-rocket",
]

WIND_SPEED_RANGE = (0.0, 20.0)
WIND_DIRECTION_RANGE = (0.0, 360.0)
LAUNCH_ANGLE_RANGE = (0.0, 90.0)
STABILITY_NUMBER_RANGE = (1.05, 3.0)

PART_RANDOMIZATION_RANGES = {
    "length": (0.05, 2.0),
    "diameter": (0.02, 0.25),
    "span": (0.02, 0.6),
    "rootchord": (0.02, 0.6),
    "tipchord": (0.02, 0.6),
    "position": (0.0, 2.0),
    "finheight": (0.02, 0.6),
    "thickness": (0.001, 0.05),
    "mass": (0.01, 5.0),
    "diametermm": (10.0, 80.0),
    "parachutediameter": (0.1, 1.5),
}

@dataclass
class FlightConfig:
    flight_index: int
    rocket_type: str
    motor: str
    wind_speed: float
    wind_direction: float
    launch_angle: float
    stability_number: float
    orc_file: Path
    csv_file: Path


def find_executable() -> Optional[Path]:
    if OPENROCKET_EXE.exists():
        return OPENROCKET_EXE
    if OPENROCKET_JAR.exists() and JAVA_EXE.exists():
        return JAVA_EXE
    for candidate in [Path("java.exe"), Path("java")]:
        if shutil.which(str(candidate)):
            return Path(candidate)
    return None


def build_openrocket_command(ork_path: Path, csv_path: Path) -> List[str]:
    if OPENROCKET_EXE.exists():
        return [str(OPENROCKET_EXE), "-nogui", "-simulate", str(ork_path), "-export", str(csv_path)]

    java_path = None
    if JAVA_EXE.exists():
        java_path = JAVA_EXE
    else:
        java_path_str = shutil.which("java") or shutil.which("java.exe")
        if java_path_str:
            java_path = Path(java_path_str)

    if java_path and OPENROCKET_JAR.exists():
        return [str(java_path), "-jar", str(OPENROCKET_JAR), "-nogui", "-simulate", str(ork_path), "-export", str(csv_path)]

    raise RuntimeError(
        "OpenRocket automation cannot find a valid OpenRocket installation. "
        "Set OPENROCKET_EXE to the OpenRocket executable path or OPENROCKET_JAR and JAVA_EXE to the Java runtime path."
    )


def parse_template(template_path: Path) -> ET.ElementTree:
    if not template_path.exists():
        raise FileNotFoundError(
            f"Template .ork file not found at {template_path}. "
            "Please place a valid OpenRocket template file named template.ork in this folder."
        )
    return ET.parse(template_path)


def format_number(value: float, precision: int = 4) -> str:
    return f"{value:.{precision}f}"


def randomize_value_for_tag(tag_name: str, current_text: Optional[str]) -> Optional[str]:
    key = tag_name.lower()
    if any(word in key for word in ["wind", "gust"]):
        return format_number(random.uniform(*WIND_SPEED_RANGE))
    if "direction" in key and "wind" in key:
        return format_number(random.uniform(*WIND_DIRECTION_RANGE))
    if "angle" in key and "launch" in key:
        return format_number(random.uniform(*LAUNCH_ANGLE_RANGE))
    if "stability" in key or "staticmargin" in key or "stabilitymargin" in key:
        return format_number(random.uniform(*STABILITY_NUMBER_RANGE))
    if any(part in key for part in ["length", "diameter", "span", "rootchord", "tipchord", "finheight", "thickness", "mass", "position"]):
        for part_key, rng in PART_RANDOMIZATION_RANGES.items():
            if part_key in key:
                return format_number(random.uniform(*rng), precision=3)
    if "parachute" in key and any(word in key for word in ["diameter", "size"]):
        return format_number(random.uniform(0.2, 1.5), precision=3)
    return None


def randomize_ork_tree(tree: ET.ElementTree, config: FlightConfig) -> None:
    root = tree.getroot()

    for elem in root.iter():
        tag_name = elem.tag.split("}")[-1] if "}" in elem.tag else elem.tag
        lower_tag = tag_name.lower()

        if lower_tag in {"rockettype", "rockettype", "type"} and elem.text:
            if any(value in elem.text.lower() for value in ["single-stage", "two-stage", "cluster", "glider"]):
                elem.text = config.rocket_type

        if "motor" in lower_tag and elem.text and len(elem.text.strip()) > 0:
            elem.text = config.motor

        if lower_tag in {"winddirection", "winddirectiondegrees", "winddir"}:
            elem.text = format_number(config.wind_direction)
        elif lower_tag in {"windspeed", "windvelocity", "wind"}:
            elem.text = format_number(config.wind_speed)
        elif lower_tag in {"launchangle", "angle", "elevation"} and "launch" in lower_tag or lower_tag == "launchangle":
            elem.text = format_number(config.launch_angle)
        elif lower_tag in {"stability", "staticmargin", "stabilitymargin"}:
            elem.text = format_number(config.stability_number)

        if elem.text:
            replacement = randomize_value_for_tag(lower_tag, elem.text.strip())
            if replacement is not None:
                elem.text = replacement

        for attrib_name, attrib_value in list(elem.attrib.items()):
            attrib_key = attrib_name.lower()
            if "motor" in attrib_key and attrib_value.strip():
                elem.attrib[attrib_name] = config.motor
            elif "type" in attrib_key and "rocket" in attrib_key:
                elem.attrib[attrib_name] = config.rocket_type
            else:
                replacement = randomize_value_for_tag(attrib_key, attrib_value)
                if replacement is not None:
                    elem.attrib[attrib_name] = replacement

    randomize_launcher(root, config)


def randomize_launcher(root: ET.Element, config: FlightConfig) -> None:
    for elem in root.iter():
        tag_name = elem.tag.split("}")[-1] if "}" in elem.tag else elem.tag
        lower_tag = tag_name.lower()

        if lower_tag in {"launchangle", "angle"} and elem.text:
            elem.text = format_number(config.launch_angle)
        if lower_tag in {"winddirection", "winddir"} and elem.text:
            elem.text = format_number(config.wind_direction)
        if lower_tag in {"windspeed", "windvelocity"} and elem.text:
            elem.text = format_number(config.wind_speed)


def configure_flight(flight_index: int) -> FlightConfig:
    rocket_type = random.choice(ROCKET_TYPES)
    motor = random.choice(MOTOR_CHOICES)
    wind_speed = random.uniform(*WIND_SPEED_RANGE)
    wind_direction = random.uniform(*WIND_DIRECTION_RANGE)
    launch_angle = random.uniform(*LAUNCH_ANGLE_RANGE)
    stability_number = random.uniform(*STABILITY_NUMBER_RANGE)

    ork_file = OUTPUT_DIR / f"flight_{flight_index:04d}.ork"
    csv_file = OUTPUT_DIR / f"flight_{flight_index:04d}.csv"

    return FlightConfig(
        flight_index=flight_index,
        rocket_type=rocket_type,
        motor=motor,
        wind_speed=wind_speed,
        wind_direction=wind_direction,
        launch_angle=launch_angle,
        stability_number=stability_number,
        orc_file=ork_file,
        csv_file=csv_file,
    )


def run_openrocket_simulation(config: FlightConfig) -> None:
    command = build_openrocket_command(config.orc_file, config.csv_file)
    completed = subprocess.run(command, capture_output=True, text=True)
    if completed.returncode != 0:
        raise RuntimeError(
            f"OpenRocket simulation failed for flight {config.flight_index + 1}: "
            f"returncode={completed.returncode}\nstdout={completed.stdout}\nstderr={completed.stderr}"
        )


def append_csv_to_combined(csv_path: Path, combined_path: Path, header_written: bool) -> bool:
    with csv_path.open(newline="", encoding="utf-8") as source_file:
        reader = csv.reader(source_file)
        rows = list(reader)
    if not rows:
        return header_written

    with combined_path.open("a", newline="", encoding="utf-8") as combined_file:
        writer = csv.writer(combined_file)
        if not header_written:
            writer.writerow(rows[0])
            header_written = True
        for row in rows[1:]:
            writer.writerow(row)
    return header_written


def ensure_output_directory() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    if COMBINED_CSV_PATH.exists():
        COMBINED_CSV_PATH.unlink()


def main() -> int:
    ensure_output_directory()
    template_tree = parse_template(TEMPLATE_ORK_PATH)
    header_written = False

    for flight_index in range(NUM_FLIGHTS):
        config = configure_flight(flight_index)
        flight_tree = ET.ElementTree(copy.deepcopy(template_tree.getroot()))
        randomize_ork_tree(flight_tree, config)
        flight_tree.write(config.orc_file, encoding="utf-8", xml_declaration=True)

        run_openrocket_simulation(config)
        header_written = append_csv_to_combined(config.csv_file, COMBINED_CSV_PATH, header_written)

        print(f"Completed launch {flight_index + 1}/{NUM_FLIGHTS}")
        sys.stdout.flush()

    print(f"All {NUM_FLIGHTS} flights completed. Combined CSV saved to {COMBINED_CSV_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
