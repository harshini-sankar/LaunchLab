/*
 * IMPORTANT: Before adding seed data to this file, read ./seed.ts.example to see an example seed data definition
 * If you are an LLM or agent, you MUST follow this above rule.
 */
import { FauxFoundry } from "@osdk/faux";
import { rocket, rocketPart, RocketTrial } from "../.osdk/src";
import { randomUUID } from "node:crypto";

const DEFAULT_ONTOLOGY_RID = "ri.ontology.main.ontology.00000000-0000-0000-0000-000000000000";
const DEFAULT_REALM = "realm";
const DEFAULT_ORG_RID = "ri.multipass..organization.00000000-0000-0000-0000-000000000000";

// ─── Seeded PRNG for reproducible "random" simulation data ──────────────────
function mulberry32(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(42);

// ─── Motor specs for simulation ─────────────────────────────────────────────
interface MotorSpec {
  totalImpulse: number;
  avgThrust: number;
  burnTime: number;
  propMass: number;
  totalMass: number;
}

const MOTOR_SPECS: Record<string, MotorSpec> = {
  "F52-5C": { totalImpulse: 78, avgThrust: 52, burnTime: 1.5, propMass: 36.6, totalMass: 91.5 },
  "F52-9C": { totalImpulse: 78, avgThrust: 52, burnTime: 1.5, propMass: 36.6, totalMass: 91.5 },
  "F42-4T": { totalImpulse: 52.9, avgThrust: 42, burnTime: 1.26, propMass: 27, totalMass: 67.5 },
  "F42-6T": { totalImpulse: 52.9, avgThrust: 42, burnTime: 1.26, propMass: 27, totalMass: 67.5 },
  "F44-4W": { totalImpulse: 41.46, avgThrust: 44, burnTime: 0.94, propMass: 19.7, totalMass: 49.25 },
  "F20-7W": { totalImpulse: 51.75, avgThrust: 20, burnTime: 2.59, propMass: 30.3, totalMass: 75.75 },
  "F15-4W": { totalImpulse: 49.61, avgThrust: 15, burnTime: 3.31, propMass: 60, totalMass: 65 },
  "F23-4FJ": { totalImpulse: 56, avgThrust: 23, burnTime: 2.43, propMass: 32, totalMass: 80 },
  "E20-7W": { totalImpulse: 35, avgThrust: 20, burnTime: 1.75, propMass: 16.2, totalMass: 40.5 },
  "E20-4W": { totalImpulse: 35, avgThrust: 20, burnTime: 1.75, propMass: 16.2, totalMass: 40.5 },
  "E30-4T": { totalImpulse: 33.6, avgThrust: 30, burnTime: 1.12, propMass: 17.8, totalMass: 44.5 },
  "E35-5W": { totalImpulse: 57.1, avgThrust: 35, burnTime: 1.63, propMass: 30, totalMass: 75 },
  "E35-5": { totalImpulse: 57.1, avgThrust: 35, burnTime: 1.63, propMass: 30, totalMass: 75 },
  "E24-7C": { totalImpulse: 50, avgThrust: 24, burnTime: 2.08, propMass: 19, totalMass: 47.5 },
};

const MOTOR_NAMES = Object.keys(MOTOR_SPECS);

// ─── Simplified physics simulation ──────────────────────────────────────────
const G = 9.81;

function simulateAltitude(
  motor: MotorSpec,
  dryWeightG: number,
  ballastG: number,
  eggG: number,
  windKts: number,
  tempC: number,
): number {
  const totalMassKg = (dryWeightG + ballastG + eggG + motor.totalMass) / 1000;
  const burnoutMassKg = totalMassKg - motor.propMass / 1000;
  const avgMassKg = (totalMassKg + burnoutMassKg) / 2;

  // Burnout velocity (simplified, partial drag during boost)
  const v_bo = motor.totalImpulse / avgMassKg - G * motor.burnTime;
  if (v_bo <= 0) return 50; // motor too weak

  // Burn altitude
  const burnAlt = 0.5 * (v_bo / 2 + v_bo) * motor.burnTime * 0.5;

  // Coast altitude (ballistic, simplified drag)
  const cdFactor = 0.45 + 0.2 * (1 - Math.min(totalMassKg, 0.8) / 0.8);
  const coastAlt = ((v_bo * v_bo) / (2 * G)) * (1 - cdFactor);

  let altitudeM = burnAlt + coastAlt;

  // Wind correction
  altitudeM *= 1 - 0.012 * windKts;

  // Temperature correction (optimal around 15C)
  altitudeM *= 1 - 0.003 * Math.abs(tempC - 15);

  // Convert to feet
  let altitudeFt = altitudeM * 3.28084;

  // Clamp to realistic range
  altitudeFt = Math.max(100, Math.min(2000, altitudeFt));

  return Math.round(altitudeFt * 10) / 10;
}

function simulateFlightTime(altitudeFt: number, parachuteIn: number): number {
  const altitudeM = altitudeFt / 3.28084;
  // Time to apogee
  const tUp = Math.sqrt((2 * altitudeM) / G);
  // Descent time (parachute-dependent)
  const descentRate = 3 + (24 - parachuteIn) * 0.3; // m/s, larger chute = slower
  const tDown = altitudeM / Math.max(descentRate, 1);
  return Math.round((tUp + tDown) * 100) / 100;
}

function assignDataSplit(): string {
  const r = rng();
  if (r < 0.7) return "train";
  if (r < 0.85) return "test";
  return "validation";
}

// ─── Parse real CSV data ────────────────────────────────────────────────────
interface RealTrial {
  launchLocation?: string;
  groundElevationFt?: number;
  windKts?: number;
  temperatureC?: number;
  humidityPct?: number;
  motor?: string;
  parachuteIn?: number;
  dryWeightG?: number;
  eggWeightG?: number;
  ballastWeightG?: number;
  glowG?: number;
  altitudeFt?: number;
  aveTimeS?: number;
  altitudeScore?: number;
  timeScore?: number;
  totalScore?: number;
  thrustTimeS?: number;
  maxAccelerationG?: number;
  topSpeedMph?: number;
  descentSpeedMph?: number;
}

function parseNum(val: string): number | undefined {
  if (!val || val.trim() === "" || val.trim().toUpperCase() === "NR" || val.trim() === "?") return undefined;
  const cleaned = val.replace(/[~%"']/g, "").trim();
  if (cleaned === "") return undefined;
  const n = parseFloat(cleaned);
  return isNaN(n) ? undefined : n;
}

function parseWind(val: string): number | undefined {
  const v = val.trim();
  if (!v || v.toUpperCase() === "NR" || v === "") return undefined;
  if (v.toLowerCase().includes("lots")) return 10;
  // "1.7 ESE", "3 E", "2 SE" → extract numeric part
  const dirMatch = v.match(/^([\d.]+)\s*[A-Za-z]*$/);
  if (dirMatch) return parseFloat(dirMatch[1]);
  // Ranges: "2-3", "1 to 5", "3 to 5", "1..6", "~3 to 5"
  const rangeMatch = v.replace(/~/g, "").match(/([\d.]+)\s*(?:to|-|\.\.)\s*([\d.]+)/);
  if (rangeMatch) return (parseFloat(rangeMatch[1]) + parseFloat(rangeMatch[2])) / 2;
  const n = parseFloat(v.replace(/[~]/g, ""));
  return isNaN(n) ? undefined : n;
}

function parseTemp(val: string): number | undefined {
  const v = val.trim();
  if (!v || v.toUpperCase() === "NR" || v === "") return undefined;
  // Check for Fahrenheit: e.g. "68F"
  const fMatch = v.match(/^(\d+)\s*F$/i);
  if (fMatch) return Math.round((((parseFloat(fMatch[1]) - 32) * 5) / 9) * 10) / 10;
  const n = parseFloat(v.replace(/[~]/g, ""));
  return isNaN(n) ? undefined : n;
}

function parseHumidity(val: string): number | undefined {
  const v = val.trim();
  if (!v || v.toUpperCase() === "NR" || v === "") return undefined;
  const cleaned = v.replace(/[~%RH]/gi, "").trim();
  if (cleaned === "") return undefined;
  const n = parseFloat(cleaned);
  return isNaN(n) ? undefined : n;
}

function parseParachute(val: string): number | undefined {
  const v = val.trim();
  if (!v || v.toUpperCase() === "NR" || v === "") return undefined;
  const cleaned = v.replace(/["'"]/g, "").trim();
  const n = parseInt(cleaned);
  return isNaN(n) ? undefined : n;
}

// Split CSV row respecting quoted fields
function splitCsvRow(row: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

// The raw CSV data (header + rows)
const RAW_CSV = `Launch Location,Ground Elevation (ft),Rocket,Flight #,Wind (kts),Temp (C),Humidity (%RH),Motor,Parachute (in),Dry Weight (g),Egg Weight (g),Ballast Weight (g),GLOW (g),Altitude (ft),Timer 1 (s),Timer 2 (s),Ave. Time (s),Altimeter Time (s),Altitude Score,Time Score,Total Score,Thrust Time (s),Max Accel (G),Ave. Accel (G),Top Speed (mph),Coast to Apogee (s),Apogee to Ejection (s),Ejection Alt (ft),Descent Speed (mph),Notes
"Ohlone College, Newark",17,Mach-1,1,2,14,~50%,F52-5C,24,237,59,0,390,1461,90,NR,90,,711,204,915,,,,,,,,,
"Ohlone College, Newark",17,Mach-1,2,2,16,~50%,F42-4T,18,237,59,227,614,730,32.94,32.7,32.82,,20,12.72,32.72,,,,,,,,,
"Ohlone College, Newark",17,Mach-2,1,3,9,~50,F42-4T,18,245,56,0,416,0,36.97,36.89,36.93,,750,0,750,NR,NR,NR,NR,NR,NR,NR,NR,
Snow Ranch,17,Mach-2,1,2,14,~50,F52-5C,24,237,59,0,390,1461,15,17,16,10,711,80,791,,,,,,,,,
Snow Ranch,17,Mach-2,2,3,15,~50%,F52-5C,25,238,60,1,391,1462,16,18,17,11,712,76,788,,,,,,,,,
Snow Ranch,17,Mach-2,3,4,16,~50%,F52-5C,26,239,61,2,392,1463,17,19,18,12,713,72,785,,,,,,,,,
Snow Ranch,17,Mach-2,4,5,17,~50%,F52-5C,27,240,62,3,393,1464,18,20,19,13,714,68,782,,,,,,,,,
Snow Ranch,291,Mach-2,1,4,17,~50,F42-4T,24,444,NR,135,559,729,42.04,42,42.02,NR,21,12.08,33.08,,,,179,,,,,
Snow Ranch,291,Mach-2,2,4,17,~50,F42-6T,24,444,52,135,559,712,34.2,35.55,34.875,NR,38,4.5,42.5,,,,178,,,,,
Snow Ranch,291,Mach-2,3,4,18,~50,F42-4T,24,444,52,125,549,730,NR,NR,0,NR,20,144,164,,,,,,,,,
Snow Ranch,291,Mach-2,1,6,62,55,F42-4T,NR,NR,57,90,NR,707,38,NR,38,NR,43,0,43,NR,NR,NR,NR,NR,NR,NR,NR,
Snow Ranch,291,Mach-2,2,7,64,51,F42-4T,NR,NR,57,110,548,716,38,NR,38,NR,34,0,34,NR,NR,NR,NR,NR,NR,NR,NR,
Snow Ranch,291,Mach-2,3,7,64,50,F42-4T,NR,NR,57,80,526,735,49,NR,49,NR,15,40,55,NR,NR,NR,NR,NR,NR,NR,NR,
Snow Ranch,291,Mach-2,4,6,66,47,F42-4T,NR,NR,NR,65,NR,755,70,NR,70,NR,5,124,129,NR,NR,NR,NR,NR,NR,NR,NR,
Snow Ranch,291,Mach-2,10,NR,NR,NR,F42-4T,NR,NR,NR,NR,NR,783,36.72,36.55,36.635,NR,33,0,33,NR,NR,NR,NR,NR,NR,NR,NR,
"Ohlone College, Newark",18,NTT-2,1,2-3,11,84,E20-7W,15,235.5,62,0,355.9,753,37.7,37.9,37.8,37.9,3,0,3,1.56,7.3,4.5,155,5.3,1.7,721,16,
"Ohlone College, Newark",18,NTT-2,2,0,11,85,E20-7W,15,235.5,62,0,368.6,721,42.9,42.28,42.59,22.6,29,14.36,43.36,1.56,7,4.4,149,5.4,1.8,681,33,
"Ohlone College, Newark",18,NTT-2,4,2-3,17,68,E20-7W,15,NR,62,0,374.1,735,37.18,37.08,37.13,37.6,15,0,15,1.57,7.2,4.4,153,5.4,0.7,728,16,
"Ohlone College, Newark",18,NTT-2,1,3,NR,NR,E20-7W,NR,NR,59,NR,368.5,711,38.83,38.89,38.86,38.8,39,0,39,1.54,7.1,4.6,156,5.3,-0.5,705,15,
"Ohlone College, Newark",18,NTT-2,2,Lots of Wind,NR,NR,E20-7W,NR,NR,NR,NR,NR,729,41.14,41.32,41.23,41.1,21,8.92,29.92,1.49,7.4,4.9,161,5.5,1,723,14,
"Ohlone College, Newark",18,NTT-2,3,,NR,NR,E20-7W,NR,NR,NR,NR,NR,736,40.29,40.66,40.475,40.8,14,5.9,19.9,1.57,8,5.1,173,5.4,-0.2,732,14,
Snow Ranch,291,Johnson and Shyan to the Max,1,NR,NR,NR,E20-4W,15,NR,59,NR,NR,719,NR,NR,41.8,41.8,31,11.2,42.2,1.52,7.2,4.6,153,5.3,0.5,717,14,
Snow Ranch,291,Johnson and Shyan to the Max,2,NR,NR,NR,E20-4W,15,NR,59,NR,NR,672,NR,NR,26.2,26.2,78,39.2,117.2,1.6,7,4.2,146,5.1,4.1,468,21,
Snow Ranch,291,Johnson and Shyan to the Max,3,NR,NR,NR,E20-4W,15,NR,59,NR,NR,349,NR,NR,10.8,10.8,401,100.8,501.8,1.68,6.8,3.5,127,3.1,0,349,39,
Snow Ranch,291,Apollo 13,1,0,18,~50%,F20-7W,15,143,61,0,370,1164,37.25,NR,37.25,,414,0,414,,,,,,,,,
Snow Ranch,291,Apollo 13,2,0,18,~50%,E30-4T,15,143,61,0,335,733,24.43,NR,24.43,,17,46.28,63.28,,,,,,,,,
"Ohlone College, Newark",19,Apollo 13,1,~3 to 5,15,~50%,E30-4T,15,143,60,0,335,665,39.17,NR,39.17,NR,85,0.68,85.68,,,,,,,,,
"Ohlone College, Newark",18,Apollo 13,1,1 to 5,15,~50%,F15-4W,15,480,59,100,798,815,NR,NR,41.4,41.4,65,9.6,74.6,3,5.3,2.1,135,4.9,-0.5,798,16,
Snow Ranch,291,Apollo 13,2,0,18,~50,F44-4W,18,NR,58,62,390,808,41.93,43,42.465,42,58,13.86,71.86,0.7,16.5,14.1,217,5.2,-1,775,14,
Snow Ranch,291,Apollo 13,3,0,20,~50,E20-4W,18,NR,58,0,339,705,44.11,NR,44.11,44.2,45,20.44,65.44,1.64,7.4,4.4,157,5.4,-0.8,694,12,
"Ohlone College, Newark",18,Apollo 13,1,NR,NR,NR,F44-4W,18,NR,56,NR,439,701,NR,NR,35.4,35.4,49,2.4,51.4,0.72,15.3,13.3,210,4.4,-0.5,670,14,
"Ohlone College, Newark",18,Apollo 13,2,NR,NR,NR,F44-4W,18,NR,56,NR,395,812,NR,NR,42.2,42.2,62,12.8,74.8,0.72,17.5,14.9,235,5.4,-1.4,768,13,
Snow Ranch,291,Apollo 13,1,1,20,~50,E35-5,18,NR,58,0,315,843,60,NR,60,,93,84,177,,,,,,,,,
Snow Ranch,291,Apollo 13,2,1..6,20,~50,E35-5,15,NR,58,51,418,769,NR,NR,0,,19,144,163,,,,,,,,,
Snow Ranch,291,Apollo 13,3,0,69,~50,E35-5,15,NR,58,62,430,586,30,NR,30,28.9,164,24,188,1,10.8,7.7,168,5.2,-0.5,585,17,
"Ohlone College, Newark",18,Apollo 13,1,NR,NR,NR,E35-5W,15,NR,57,63,432,455,NR,NR,24.5,24.5,295,46,341,0.99,11.5,8.4,182,4.1,-0.2,445,15,
"Ohlone College, Newark",18,Apollo 13,2,NR,NR,NR,E35-5W,15,NR,57,59,432,539,NR,NR,23.8,23.8,211,48.8,259.8,0.94,13.3,9.5,197,2.1,-0.2,505,16,
"Ohlone College, Newark",18,Apollo 13,3,NR,NR,NR,E35-5W,15,NR,57,10,370,166,NR,NR,9.4,9.4,584,106.4,690.4,0.76,13.5,10.5,174,0.1,0,139,10,
"Ohlone College, Newark",18,Apollo 13,1,NR,NR,NR,E35-5W,15,NR,NR,NR,404,780,41.2,NR,41.2,NR,30,8.8,38.8,NR,NR,NR,NR,NR,NR,NR,NR,
"Ohlone College, Newark",18,Apollo 13,2,NR,NR,NR,E35-5W,15,NR,NR,NR,420,726,38,38.15,38.075,NR,24,0,24,NR,NR,NR,NR,NR,NR,NR,NR,
"Ohlone College, Newark",18,Apollo 13,3,NR,NR,NR,E35-5W,15,NR,NR,NR,413,715,36.24,NR,36.24,NR,35,0,35,NR,NR,NR,NR,NR,NR,NR,NR,
"Ohlone College, Newark",18,??,1,1.7 ESE,20,65,E24-7C,15,293,57.1,62.1,439,480,19,21,20,19.6,270,64,334,1.48,6.9,4.8,157,4.4,2.5,403,24,
"Ohlone College, Newark",18,??,2,1.7 ESE,21,63,E24-7C,15,293,57.1,0,380,759,36,35.7,35.85,36.1,9,0.6,9.6,1.43,8,5.7,177,5.6,0.3,758,17,
"Ohlone College, Newark",18,??,3,1.7 E,21.7,62,E24-7C,15,293,57.1,0,378,734,33,23.6,28.3,23.5,16,30.8,46.8,1.37,8.4,6.1,182,7.1,-0.4,710,32,
"Ohlone College, Newark",18,??,4,2.61 E,22.8,60,E24-7C,15,NR,57.1,0,NR,0,37.5,37.5,37.5,NR,750,65.6,815.6,NR,NR,NR,NR,NR,NR,NR,NR,
Snow Ranch,291,??,1,5.2,19,47,E24-7C,15,283,56,0,NR,385,20,20,20,16.7,365,64,429,1.82,5.86,3.36,131,3.5,3.1,278,25,
Snow Ranch,291,??,2,5.2,20,45,E24-7C,15,283,56,0,NR,601,22.14,22.2,22.17,22.2,149,55.32,204.32,1.65,6.9,4.2,150,4.8,1.3,587,28,
"Ohlone College, Newark",18,??,1,3 E,18,74,E24-7C,15,313,60,0,384,663,35.06,35,35.03,27.1,87,3.88,90.88,1.6,7.5,4.2,148,5,2,624,22,
"Ohlone College, Newark",18,??,2,2 SE,19,72,F23-4FJ,15,297,60,0,390,0,38,36,37,,750,0,750,,,,,,,,,
"Ohlone College, Newark",18,??,2,4 SE,20,55,E35-5W,15,317,60,0,355,774,25,NR,25,26,24,44,68,0.95,12.4,9.36,192,5.5,0,774,27,
Monte Vista HS,457,??,1,NR,NR,NR,E35-5W,NR,NR,NR,NR,NR,797,43.36,,43.36,42.8,47,17.44,64.44,1.13,10.4,8.2,203,5.9,2.7,711,14,
Monte Vista HS,457,??,2,NR,NR,NR,E35-5W,NR,NR,NR,NR,NR,739,39.23,39.72,39.475,40,11,1.9,12.9,1.11,9.7,8,195,5.9,1.7,697,15,
Monte Vista HS,457,??,3,NR,NR,NR,E35-5W,NR,NR,NR,NR,NR,768,35.86,37.01,36.435,38.7,18,0,18,1.9,10.2,8.3,197,5.7,2.4,707,16,`;

function parseRealData(): RealTrial[] {
  const lines = RAW_CSV.split("\n").filter(l => l.trim().length > 0);
  const trials: RealTrial[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvRow(lines[i]);
    if (cols.length < 28) continue;

    const motor = cols[7]?.trim();
    if (!motor || motor === "" || motor.toUpperCase() === "NR") continue;

    const altitude = parseNum(cols[13]);
    if (altitude === undefined || altitude === 0) continue;

    const aveTime = parseNum(cols[16]);

    // Parse "68F" temperatures — the temp column is index 5
    const trial: RealTrial = {
      launchLocation: cols[0] || undefined,
      groundElevationFt: parseNum(cols[1]) as number | undefined,
      windKts: parseWind(cols[4]),
      temperatureC: parseTemp(cols[5]),
      humidityPct: parseHumidity(cols[6]),
      motor,
      parachuteIn: parseParachute(cols[8]),
      dryWeightG: parseNum(cols[9]),
      eggWeightG: parseNum(cols[10]),
      ballastWeightG: parseNum(cols[11]),
      glowG: parseNum(cols[12]),
      altitudeFt: altitude,
      aveTimeS: aveTime && aveTime > 0 ? aveTime : undefined,
      altitudeScore: parseNum(cols[18]),
      timeScore: parseNum(cols[19]),
      totalScore: parseNum(cols[20]),
      thrustTimeS: parseNum(cols[21]),
      maxAccelerationG: parseNum(cols[22]),
      topSpeedMph: parseNum(cols[24]),
      descentSpeedMph: parseNum(cols[28]),
    };

    trials.push(trial);
  }

  return trials;
}

// ─── Main Seed Function ─────────────────────────────────────────────────────
export const seed = (fauxFoundry: FauxFoundry) => {
  const dataStore = fauxFoundry.getDataStore(DEFAULT_ONTOLOGY_RID);

  // Register a default user
  const userId = "8f81fd22-021b-4937-9de3-d0a62484d2f0";
  fauxFoundry.admin.registerUser({
    id: userId,
    username: "rocketbuilder",
    givenName: "Alex",
    familyName: "Shepard",
    email: "alex.shepard@rocketbuilders.dev",
    realm: DEFAULT_REALM,
    organization: DEFAULT_ORG_RID,
    status: "ACTIVE",
    attributes: {},
  });
  fauxFoundry.admin.setCurrentUser(userId);

  // ─── Rocket 1: Saturn Scout ─────────────────────────────────────────────
  const saturnScoutId = randomUUID();
  const saturnScout = dataStore.registerObject(rocket, {
    rocketId: saturnScoutId,
    rocketName: "Saturn Scout",
    rocketDescription:
      "A classic mid-power model rocket featuring a 41mm airframe with parachute recovery. Designed for E and F motors, reaching altitudes of 300-500 meters.",
  });

  const saturnScoutParts = [
    {
      partName: "Ogive Nose Cone",
      partType: "Nose Cone",
      lengthMm: 120,
      diameterMm: 41,
      sortOrder: 1,
      material: "Plastic",
      massGrams: 28.5,
    },
    {
      partName: "Parachute",
      partType: "Parachute",
      lengthMm: 60,
      diameterMm: 41,
      sortOrder: 2,
      material: "Cardboard",
      massGrams: 12.0,
    },
    {
      partName: "Main Body Tube",
      partType: "Body Tube",
      lengthMm: 200,
      diameterMm: 41,
      sortOrder: 3,
      material: "Cardboard",
      massGrams: 22.4,
      innerDiameterMm: 39.0,
      thicknessMm: 1.0,
    },
    {
      partName: "Tube Coupler",
      partType: "Coupler",
      lengthMm: 30,
      diameterMm: 38,
      sortOrder: 4,
      material: "Cardboard",
      massGrams: 5.8,
      innerDiameterMm: 36.0,
      thicknessMm: 1.0,
    },
    {
      partName: "Triform Fin Set",
      partType: "Fin Set",
      lengthMm: 80,
      diameterMm: 41,
      sortOrder: 5,
      material: "Plywood",
      massGrams: 18.6,
      finShape: "Trapezoidal",
      finRootChordMm: 80,
      finTipChordMm: 40,
      finSpanMm: 55,
      finSweepMm: 15,
      finCount: 3,
      thicknessMm: 2.4,
    },
    {
      partName: "29mm Inner Body Tube (Motor Mount)",
      partType: "Inner Body Tube",
      lengthMm: 70,
      diameterMm: 32,
      sortOrder: 7,
      material: "Cardboard",
      massGrams: 6.5,
      innerDiameterMm: 29.5,
      thicknessMm: 1.25,
    },
    {
      partName: "Forward Centering Ring",
      partType: "Centering Ring",
      lengthMm: 3,
      diameterMm: 39,
      sortOrder: 8,
      material: "Plywood",
      massGrams: 3.2,
      innerDiameterMm: 29.5,
      thicknessMm: 3.0,
    },
    {
      partName: "Aft Centering Ring",
      partType: "Centering Ring",
      lengthMm: 3,
      diameterMm: 39,
      sortOrder: 9,
      material: "Plywood",
      massGrams: 3.2,
      innerDiameterMm: 29.5,
      thicknessMm: 3.0,
    },
  ];

  for (const part of saturnScoutParts) {
    const partObj = dataStore.registerObject(rocketPart, {
      partId: randomUUID(),
      rocketId: saturnScoutId,
      ...part,
    });
    dataStore.registerLink(saturnScout, "rocketToRocketParts_parts", partObj, "rocketToRocketParts_rocket");
  }

  // ─── Rocket 2: Viper X ─────────────────────────────────────────────────
  const viperXId = randomUUID();
  const viperX = dataStore.registerObject(rocket, {
    rocketId: viperXId,
    rocketName: "Viper X",
    rocketDescription:
      "A high-performance Level 1 rocket built on a 54mm airframe. Optimized for H and I motors with dual-deploy recovery, capable of reaching 800+ meters.",
  });

  const viperXParts = [
    {
      partName: "Von Karman Nose Cone",
      partType: "Nose Cone",
      lengthMm: 180,
      diameterMm: 54,
      sortOrder: 1,
      material: "Fiberglass",
      massGrams: 85.0,
    },
    {
      partName: "Drogue Parachute",
      partType: "Parachute",
      lengthMm: 100,
      diameterMm: 54,
      sortOrder: 2,
      material: "Fiberglass",
      massGrams: 42.0,
    },
    {
      partName: "Upper Airframe Tube",
      partType: "Body Tube",
      lengthMm: 300,
      diameterMm: 54,
      sortOrder: 3,
      material: "Fiberglass",
      massGrams: 78.5,
      innerDiameterMm: 52.0,
      thicknessMm: 1.0,
    },
    {
      partName: "Airframe Coupler",
      partType: "Coupler",
      lengthMm: 50,
      diameterMm: 51,
      sortOrder: 4,
      material: "Fiberglass",
      massGrams: 25.0,
      innerDiameterMm: 49.0,
      thicknessMm: 1.0,
    },
    {
      partName: "Lower Airframe Tube",
      partType: "Body Tube",
      lengthMm: 250,
      diameterMm: 54,
      sortOrder: 5,
      material: "Fiberglass",
      massGrams: 65.4,
      innerDiameterMm: 52.0,
      thicknessMm: 1.0,
    },
    {
      partName: "Swept Delta Fin Set",
      partType: "Fin Set",
      lengthMm: 110,
      diameterMm: 54,
      sortOrder: 6,
      material: "Carbon Fiber",
      massGrams: 52.3,
      finShape: "Swept",
      finRootChordMm: 110,
      finTipChordMm: 30,
      finSpanMm: 90,
      finSweepMm: 45,
      finCount: 3,
      thicknessMm: 1.6,
    },
    {
      partName: "38mm Motor Tube",
      partType: "Inner Body Tube",
      lengthMm: 305,
      diameterMm: 41,
      sortOrder: 8,
      material: "Cardboard",
      massGrams: 18.5,
      innerDiameterMm: 38.5,
      thicknessMm: 1.25,
    },
    {
      partName: "Forward Centering Ring",
      partType: "Centering Ring",
      lengthMm: 5,
      diameterMm: 52,
      sortOrder: 9,
      material: "Plywood",
      massGrams: 8.5,
      innerDiameterMm: 38.5,
      thicknessMm: 5.0,
    },
    {
      partName: "Mid Centering Ring",
      partType: "Centering Ring",
      lengthMm: 5,
      diameterMm: 52,
      sortOrder: 10,
      material: "Plywood",
      massGrams: 8.5,
      innerDiameterMm: 38.5,
      thicknessMm: 5.0,
    },
    {
      partName: "Aft Centering Ring",
      partType: "Centering Ring",
      lengthMm: 5,
      diameterMm: 52,
      sortOrder: 11,
      material: "Plywood",
      massGrams: 8.5,
      innerDiameterMm: 38.5,
      thicknessMm: 5.0,
    },
    {
      partName: "Nose Weight",
      partType: "Miscellaneous Mass",
      lengthMm: 20,
      diameterMm: 50,
      sortOrder: 12,
      material: "Aluminum",
      massGrams: 45.0,
    },
  ];

  for (const part of viperXParts) {
    const partObj = dataStore.registerObject(rocketPart, {
      partId: randomUUID(),
      rocketId: viperXId,
      ...part,
    });
    dataStore.registerLink(viperX, "rocketToRocketParts_parts", partObj, "rocketToRocketParts_rocket");
  }

  // ─── Rocket 3: Stardust Mini ────────────────────────────────────────────
  const stardustMiniId = randomUUID();
  const stardustMini = dataStore.registerObject(rocket, {
    rocketId: stardustMiniId,
    rocketName: "Stardust Mini",
    rocketDescription:
      "A beginner-friendly low-power rocket with a 24mm airframe. Perfect for A through C motors with streamer recovery, reaching 50-150 meters.",
  });

  const stardustMiniParts = [
    {
      partName: "Conical Nose Cone",
      partType: "Nose Cone",
      lengthMm: 65,
      diameterMm: 24,
      sortOrder: 1,
      material: "Plastic",
      massGrams: 8.5,
    },
    {
      partName: "Streamer Parachute",
      partType: "Parachute",
      lengthMm: 40,
      diameterMm: 24,
      sortOrder: 2,
      material: "Cardboard",
      massGrams: 4.2,
    },
    {
      partName: "Main Body Tube",
      partType: "Body Tube",
      lengthMm: 150,
      diameterMm: 24,
      sortOrder: 3,
      material: "Cardboard",
      massGrams: 7.8,
      innerDiameterMm: 23.0,
      thicknessMm: 0.5,
    },
    {
      partName: "Clipped Delta Fin Set",
      partType: "Fin Set",
      lengthMm: 50,
      diameterMm: 24,
      sortOrder: 4,
      material: "Balsa Wood",
      massGrams: 3.6,
      finShape: "Clipped Delta",
      finRootChordMm: 50,
      finTipChordMm: 20,
      finSpanMm: 35,
      finSweepMm: 10,
      finCount: 3,
      thicknessMm: 2.4,
    },
    {
      partName: "18mm Inner Body Tube (Motor Mount)",
      partType: "Inner Body Tube",
      lengthMm: 70,
      diameterMm: 19,
      sortOrder: 6,
      material: "Cardboard",
      massGrams: 2.5,
      innerDiameterMm: 18.0,
      thicknessMm: 0.5,
    },
    {
      partName: "Forward Centering Ring",
      partType: "Centering Ring",
      lengthMm: 2,
      diameterMm: 23,
      sortOrder: 7,
      material: "Cardboard",
      massGrams: 0.8,
      innerDiameterMm: 18.5,
      thicknessMm: 2.0,
    },
    {
      partName: "Aft Centering Ring",
      partType: "Centering Ring",
      lengthMm: 2,
      diameterMm: 23,
      sortOrder: 8,
      material: "Cardboard",
      massGrams: 0.8,
      innerDiameterMm: 18.5,
      thicknessMm: 2.0,
    },
    {
      partName: "Clay Nose Weight",
      partType: "Miscellaneous Mass",
      lengthMm: 10,
      diameterMm: 22,
      sortOrder: 9,
      material: "Plastic",
      massGrams: 5.0,
    },
  ];

  for (const part of stardustMiniParts) {
    const partObj = dataStore.registerObject(rocketPart, {
      partId: randomUUID(),
      rocketId: stardustMiniId,
      ...part,
    });
    dataStore.registerLink(stardustMini, "rocketToRocketParts_parts", partObj, "rocketToRocketParts_rocket");
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ─── ROCKET TRIAL DATA ────────────────────────────────────────────────────
  // ═══════════════════════════════════════════════════════════════════════════

  let trialId = 1;

  // ─── Part 1: Real launch data from CSV ──────────────────────────────────
  const realTrials = parseRealData();

  for (const t of realTrials) {
    const motorSpec = t.motor ? MOTOR_SPECS[t.motor] : undefined;

    const props: Record<string, unknown> = {
      trialId: String(trialId++),
      dataSplit: assignDataSplit(),
      motor: t.motor,
      altitudeFt: t.altitudeFt,
    };

    if (t.aveTimeS !== undefined) props.aveTimeS = t.aveTimeS;
    if (t.launchLocation !== undefined) props.launchLocation = t.launchLocation;
    if (t.groundElevationFt !== undefined) props.groundElevationFt = String(t.groundElevationFt);
    if (t.windKts !== undefined) props.windKts = t.windKts;
    if (t.temperatureC !== undefined) props.temperatureC = t.temperatureC;
    if (t.humidityPct !== undefined) props.humidityPct = t.humidityPct;
    if (t.parachuteIn !== undefined) props.parachuteIn = String(t.parachuteIn);
    if (t.dryWeightG !== undefined) props.dryWeightG = t.dryWeightG;
    if (t.eggWeightG !== undefined) props.eggWeightG = t.eggWeightG;
    if (t.ballastWeightG !== undefined) props.ballastWeightG = t.ballastWeightG;
    if (t.glowG !== undefined) props.glowG = t.glowG;
    if (t.altitudeScore !== undefined) props.altitudeScore = t.altitudeScore;
    if (t.timeScore !== undefined) props.timeScore = t.timeScore;
    if (t.totalScore !== undefined) props.totalScore = t.totalScore;
    if (t.thrustTimeS !== undefined) props.thrustTimeS = t.thrustTimeS;
    if (t.maxAccelerationG !== undefined) props.maxAccelerationG = t.maxAccelerationG;
    if (t.topSpeedMph !== undefined) props.topSpeedMph = t.topSpeedMph;
    if (t.descentSpeedMph !== undefined) props.descentSpeedMph = t.descentSpeedMph;

    // Add motor specs if available
    if (motorSpec) {
      props.totalImpulseNs = motorSpec.totalImpulse;
      props.avgThrustN = motorSpec.avgThrust;
      if (t.thrustTimeS === undefined) props.thrustTimeS = motorSpec.burnTime;
    }

    dataStore.registerObject(RocketTrial, props);
  }

  // ─── Part 2: Physics-simulated trial data ───────────────────────────────
  const locations = [
    { name: "Ohlone College, Newark", elevation: 18 },
    { name: "Snow Ranch", elevation: 291 },
    { name: "Monte Vista HS", elevation: 457 },
    { name: "Ohlone College, Newark", elevation: 17 },
    { name: "Snow Ranch", elevation: 17 },
  ];

  const parachuteSizes = [15, 18, 24];
  const dryWeights = [140, 170, 200, 235, 250, 280, 300, 320, 350, 380, 420, 450, 480];
  const ballastWeights = [0, 10, 25, 50, 62, 80, 100, 125, 135];
  const windSpeeds = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15];
  const temperatures = [5, 8, 11, 14, 16, 18, 20, 22, 25, 28, 30, 35];
  const humidities = [20, 30, 40, 47, 50, 55, 60, 65, 72, 80, 85, 90];

  // Generate 260 simulated trials
  for (let i = 0; i < 260; i++) {
    const motorName = MOTOR_NAMES[Math.floor(rng() * MOTOR_NAMES.length)];
    const motorSpec = MOTOR_SPECS[motorName];
    const loc = locations[Math.floor(rng() * locations.length)];
    const parachute = parachuteSizes[Math.floor(rng() * parachuteSizes.length)];
    const dryWeight = dryWeights[Math.floor(rng() * dryWeights.length)];
    const ballast = ballastWeights[Math.floor(rng() * ballastWeights.length)];
    const eggWeight = Math.round((55 + rng() * 10) * 10) / 10;
    const wind = windSpeeds[Math.floor(rng() * windSpeeds.length)];
    const temp = temperatures[Math.floor(rng() * temperatures.length)];
    const humidity = humidities[Math.floor(rng() * humidities.length)];

    // Compute GLOW
    const glowG = Math.round((dryWeight + ballast + eggWeight + motorSpec.totalMass) * 10) / 10;

    // Simulate altitude
    let altFt = simulateAltitude(motorSpec, dryWeight, ballast, eggWeight, wind, temp);
    // Add noise (+/- 8%)
    const noise = 1 + (rng() - 0.5) * 0.16;
    altFt = Math.round(altFt * noise * 10) / 10;
    altFt = Math.max(100, altFt);

    // Simulate flight time
    let flightTime = simulateFlightTime(altFt, parachute);
    const timeNoise = 1 + (rng() - 0.5) * 0.12;
    flightTime = Math.round(flightTime * timeNoise * 100) / 100;

    // Compute scores relative to target (750ft altitude, 35s time)
    const altitudeScore = Math.round(Math.abs(750 - altFt) * 10) / 10;
    const timeScore = Math.round(Math.abs(35 - flightTime) * 8 * 10) / 10;
    const totalScore = Math.round((altitudeScore + timeScore) * 10) / 10;

    // Simulate top speed (mph) from burnout velocity
    const totalMassKg = glowG / 1000;
    const burnoutMassKg = totalMassKg - motorSpec.propMass / 1000;
    const avgMassKg = (totalMassKg + burnoutMassKg) / 2;
    const vBo = motorSpec.totalImpulse / avgMassKg - G * motorSpec.burnTime;
    const topSpeedMph = Math.round(Math.max(vBo, 10) * 2.237 * 10) / 10;

    // Simulate max acceleration (G)
    const maxAccelG = Math.round(((motorSpec.avgThrust * 1.8) / (totalMassKg * G)) * 100) / 100;

    // Simulate descent speed (mph) based on parachute size
    const parachuteM = parachute * 0.0254;
    const parachuteArea = Math.PI * (parachuteM / 2) * (parachuteM / 2);
    const descentMs = Math.sqrt((2 * burnoutMassKg * G) / (1.225 * 1.5 * parachuteArea));
    const descentSpeedMph = Math.round(descentMs * 2.237 * 10) / 10;

    dataStore.registerObject(RocketTrial, {
      trialId: String(trialId++),
      dataSplit: assignDataSplit(),
      motor: motorName,
      altitudeFt: altFt,
      aveTimeS: flightTime,
      launchLocation: loc.name,
      groundElevationFt: String(loc.elevation),
      windKts: wind,
      temperatureC: temp,
      humidityPct: humidity,
      parachuteIn: String(parachute),
      dryWeightG: dryWeight,
      eggWeightG: eggWeight,
      ballastWeightG: ballast,
      glowG: glowG,
      totalImpulseNs: motorSpec.totalImpulse,
      avgThrustN: motorSpec.avgThrust,
      thrustTimeS: motorSpec.burnTime,
      topSpeedMph: topSpeedMph,
      maxAccelerationG: maxAccelG,
      descentSpeedMph: descentSpeedMph,
      altitudeScore: altitudeScore,
      timeScore: timeScore,
      totalScore: totalScore,
    });
  }
};
