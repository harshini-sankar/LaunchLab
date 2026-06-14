import {
  actionType,
  createObjectActionImplementation,
  deleteObjectActionImplementation,
  modifyObjectActionImplementation,
  objectType,
  oneToManyLinkType,
  ontology,
  queryType,
} from "@palantir/pilot-ontology-api";

// ─── Object Types ───────────────────────────────────────────────────────────

const rocket = objectType({
  apiName: "rocket",
  displayName: "Rocket",
  pluralDisplayName: "Rockets",
  icon: {
    name: "rocket",
    color: "#D9822B",
  },
  properties: {
    rocketId: {
      displayName: "Rocket ID",
      nullable: false,
      type: { type: "string" },
    },
    rocketName: {
      displayName: "Rocket Name",
      nullable: false,
      type: { type: "string" },
    },
    rocketDescription: {
      displayName: "Description",
      nullable: true,
      type: { type: "string" },
    },
  },
  primaryKeyPropertyApiName: "rocketId",
  titlePropertyApiName: "rocketName",
});

const rocketPart = objectType({
  apiName: "rocketPart",
  displayName: "Rocket Part",
  pluralDisplayName: "Rocket Parts",
  icon: {
    name: "cog",
    color: "#137CBD",
  },
  properties: {
    partId: {
      displayName: "Part ID",
      nullable: false,
      type: { type: "string" },
    },
    partName: {
      displayName: "Part Name",
      nullable: false,
      type: { type: "string" },
    },
    partType: {
      displayName: "Part Type",
      nullable: false,
      type: { type: "string" },
    },
    lengthMm: {
      displayName: "Length (mm)",
      nullable: false,
      type: { type: "double" },
    },
    diameterMm: {
      displayName: "Diameter (mm)",
      nullable: false,
      type: { type: "double" },
    },
    sortOrder: {
      displayName: "Sort Order",
      nullable: false,
      type: { type: "integer" },
    },
    rocketId: {
      displayName: "Rocket ID",
      nullable: false,
      type: { type: "string" },
    },
    material: {
      displayName: "Material",
      nullable: true,
      type: { type: "string" },
    },
    massGrams: {
      displayName: "Mass (g)",
      nullable: true,
      type: { type: "double" },
    },
    finShape: {
      displayName: "Fin Shape",
      nullable: true,
      type: { type: "string" },
    },
    finRootChordMm: {
      displayName: "Fin Root Chord (mm)",
      nullable: true,
      type: { type: "double" },
    },
    finTipChordMm: {
      displayName: "Fin Tip Chord (mm)",
      nullable: true,
      type: { type: "double" },
    },
    finSpanMm: {
      displayName: "Fin Span (mm)",
      nullable: true,
      type: { type: "double" },
    },
    finSweepMm: {
      displayName: "Fin Sweep (mm)",
      nullable: true,
      type: { type: "double" },
    },
    finCount: {
      displayName: "Fin Count",
      nullable: true,
      type: { type: "integer" },
    },
    innerDiameterMm: {
      displayName: "Inner Diameter (mm)",
      nullable: true,
      type: { type: "double" },
    },
    thicknessMm: {
      displayName: "Thickness (mm)",
      nullable: true,
      type: { type: "double" },
    },
    noseShape: {
      displayName: "Nose Shape",
      nullable: true,
      type: { type: "string" },
    },
    noseShapeParam: {
      displayName: "Nose Shape Parameter",
      nullable: true,
      type: { type: "double" },
    },
    positionMm: {
      displayName: "Position (mm)",
      nullable: true,
      type: { type: "double" },
    },
    positionReference: {
      displayName: "Position Reference",
      nullable: true,
      type: { type: "string" },
    },
    finMountType: {
      displayName: "Fin Mount Type",
      nullable: true,
      type: { type: "string" },
    },
    finTabLengthMm: {
      displayName: "Fin Tab Length (mm)",
      nullable: true,
      type: { type: "double" },
    },
    finTabHeightMm: {
      displayName: "Fin Tab Height (mm)",
      nullable: true,
      type: { type: "double" },
    },
    ballastMassGrams: {
      displayName: "Ballast Mass (g)",
      nullable: true,
      type: { type: "double" },
    },
  },
  primaryKeyPropertyApiName: "partId",
  titlePropertyApiName: "partName",
});

const rocketTrial = objectType({
  apiName: "RocketTrial",
  displayName: "Rocket Trial",
  pluralDisplayName: "Rocket Trials",
  icon: {
    name: "rocket-slant",
    color: "#E0592A",
  },
  properties: {
    trialId: {
      displayName: "Trial ID",
      nullable: false,
      type: { type: "long" },
    },
    motor: {
      displayName: "Motor",
      nullable: true,
      type: { type: "string" },
    },
    dataSplit: {
      displayName: "Data Split",
      nullable: true,
      type: { type: "string" },
    },
    predictedAltitudeFt: {
      displayName: "Predicted Altitude",
      nullable: true,
      type: { type: "double" },
    },
    predictedAveTimeS: {
      displayName: "Predicted Flight Time",
      nullable: true,
      type: { type: "double" },
    },
    altitudeFt: {
      displayName: "Altitude (Actual)",
      nullable: true,
      type: { type: "double" },
    },
    aveTimeS: {
      displayName: "Flight Time (Actual)",
      nullable: true,
      type: { type: "double" },
    },
    altitudeErrorFt: {
      displayName: "Altitude Error",
      nullable: true,
      type: { type: "double" },
    },
    altitudeErrorPct: {
      displayName: "Altitude Error %",
      nullable: true,
      type: { type: "double" },
    },
    timeErrorS: {
      displayName: "Time Error",
      nullable: true,
      type: { type: "double" },
    },
    altitudeScore: {
      displayName: "Altitude Score",
      nullable: true,
      type: { type: "double" },
    },
    timeScore: {
      displayName: "Time Score",
      nullable: true,
      type: { type: "double" },
    },
    totalScore: {
      displayName: "Total Score",
      nullable: true,
      type: { type: "double" },
    },
    windKts: {
      displayName: "Wind Speed",
      nullable: true,
      type: { type: "double" },
    },
    topSpeedMph: {
      displayName: "Top Speed",
      nullable: true,
      type: { type: "double" },
    },
    temperatureC: {
      displayName: "Temperature",
      nullable: true,
      type: { type: "double" },
    },
    humidityPct: {
      displayName: "Humidity",
      nullable: true,
      type: { type: "double" },
    },
    launchLocation: {
      displayName: "Launch Location",
      nullable: true,
      type: { type: "string" },
    },
    eggWeightG: {
      displayName: "Egg Weight",
      nullable: true,
      type: { type: "double" },
    },
    ballastWeightG: {
      displayName: "Ballast Weight",
      nullable: true,
      type: { type: "double" },
    },
    glowG: {
      displayName: "Gross Liftoff Weight",
      nullable: true,
      type: { type: "double" },
    },
    dryWeightG: {
      displayName: "Dry Weight",
      nullable: true,
      type: { type: "double" },
    },
    parachuteIn: {
      displayName: "Parachute Size",
      nullable: true,
      type: { type: "long" },
    },
    groundElevationFt: {
      displayName: "Ground Elevation",
      nullable: true,
      type: { type: "long" },
    },
    totalImpulseNs: {
      displayName: "Total Impulse",
      nullable: true,
      type: { type: "double" },
    },
    avgThrustN: {
      displayName: "Average Thrust",
      nullable: true,
      type: { type: "double" },
    },
    thrustTimeS: {
      displayName: "Thrust Time",
      nullable: true,
      type: { type: "double" },
    },
    maxAccelerationG: {
      displayName: "Max Acceleration",
      nullable: true,
      type: { type: "double" },
    },
    descentSpeedMph: {
      displayName: "Descent Speed",
      nullable: true,
      type: { type: "double" },
    },
  },
  primaryKeyPropertyApiName: "trialId",
  titlePropertyApiName: "trialId",
});

const flightLog = objectType({
  apiName: "flightLog",
  displayName: "Flight Log",
  pluralDisplayName: "Flight Logs",
  icon: {
    name: "clipboard",
    color: "#7157D9",
  },
  properties: {
    flightLogId: {
      displayName: "Flight Log ID",
      nullable: false,
      type: { type: "string" },
    },
    rocketId: {
      displayName: "Rocket ID",
      nullable: true,
      type: { type: "string" },
    },
    flightName: {
      displayName: "Flight Name",
      nullable: false,
      type: { type: "string" },
    },
    simulatedMassG: {
      displayName: "Simulated Mass (g)",
      nullable: true,
      type: { type: "double" },
    },
    realMassG: {
      displayName: "Real Mass (g)",
      nullable: true,
      type: { type: "double" },
    },
    motorType: {
      displayName: "Motor Type",
      nullable: true,
      type: { type: "string" },
    },
    motorWeight: {
      displayName: "Motor Weight (g)",
      nullable: true,
      type: { type: "double" },
    },
    motorSerialNumber: {
      displayName: "Motor Serial Number",
      nullable: true,
      type: { type: "string" },
    },
    parachuteColor: {
      displayName: "Parachute Color",
      nullable: true,
      type: { type: "string" },
    },
    parachuteSizeMm: {
      displayName: "Parachute Size (mm)",
      nullable: true,
      type: { type: "double" },
    },
    ballastWeightG: {
      displayName: "Ballast Weight (g)",
      nullable: true,
      type: { type: "double" },
    },
    tiltAngleDeg: {
      displayName: "Tilt Angle (deg)",
      nullable: true,
      type: { type: "double" },
    },
    launchTime: {
      displayName: "Launch Time",
      nullable: true,
      type: { type: "string" },
    },
    windSpeedMs: {
      displayName: "Wind Speed (m/s)",
      nullable: true,
      type: { type: "double" },
    },
    ejectionTimeSec: {
      displayName: "Ejection Time (s)",
      nullable: true,
      type: { type: "double" },
    },
    landingTimeSec: {
      displayName: "Landing Time (s)",
      nullable: true,
      type: { type: "double" },
    },
    altimeterHeightM: {
      displayName: "Altimeter Height (m)",
      nullable: true,
      type: { type: "double" },
    },
    altimeterNumber: {
      displayName: "Altimeter Number",
      nullable: true,
      type: { type: "string" },
    },
    comments: {
      displayName: "Comments",
      nullable: true,
      type: { type: "string" },
    },
  },
  primaryKeyPropertyApiName: "flightLogId",
  titlePropertyApiName: "flightName",
});

// ─── Query Types ────────────────────────────────────────────────────────────

const predictRocketLaunch = queryType({
  apiName: "predictRocketLaunch",
  displayName: "Predict Rocket Launch",
  parameters: {
    motor: { type: { type: "string" } },
    dry_weight_g: { type: { type: "double" } },
    egg_weight_g: { type: { type: "double" } },
    ballast_weight_g: { type: { type: "double" } },
    glow_g: { type: { type: "double" } },
    parachute_in: { type: { type: "double" } },
    wind_kts: { type: { type: "double" } },
    temperature_c: { type: { type: "double" } },
    humidity_pct: { type: { type: "double" } },
    ground_elevation_ft: { type: { type: "double" } },
    launch_location: { type: { type: "string" } },
    total_impulse_Ns: { type: { type: "double" } },
    avg_thrust_N: { type: { type: "double" } },
    thrust_time_s: { type: { type: "double" } },
  },
  output: {
    type: "struct",
    fields: [
      { name: "predicted_altitude_ft", fieldType: { type: "double" } },
      { name: "predicted_ave_time_s", fieldType: { type: "double" } },
    ],
  },
});

// ─── Link Types ─────────────────────────────────────────────────────────────

const rocketToRocketParts = oneToManyLinkType({
  one: {
    objectType: rocket,
    linkApiName: "rocketToRocketParts_parts",
  },
  toMany: {
    objectType: rocketPart,
    linkApiName: "rocketToRocketParts_rocket",
    foreignKeyPropertyApiName: "rocketId",
  },
});

const rocketToFlightLogs = oneToManyLinkType({
  one: {
    objectType: rocket,
    linkApiName: "rocketToFlightLogs_flightLogs",
  },
  toMany: {
    objectType: flightLog,
    linkApiName: "rocketToFlightLogs_rocket",
    foreignKeyPropertyApiName: "rocketId",
  },
});

// ─── Action Types ───────────────────────────────────────────────────────────

// Create Flight Log
const createFlightLog = actionType({
  apiName: "create-flight-log",
  displayName: "Create Flight Log",
  icon: { name: "plus", color: "#7157D9" },
  parameters: {
    flightLogId: {
      displayName: "Flight Log ID",
      required: true,
      type: { type: "string" },
    },
    rocketId: {
      displayName: "Rocket ID",
      required: false,
      type: { type: "string" },
    },
    flightName: {
      displayName: "Flight Name",
      required: true,
      type: { type: "string" },
    },
    simulatedMassG: {
      displayName: "Simulated Mass (g)",
      required: false,
      type: { type: "double" },
    },
    realMassG: {
      displayName: "Real Mass (g)",
      required: false,
      type: { type: "double" },
    },
    motorType: {
      displayName: "Motor Type",
      required: false,
      type: { type: "string" },
    },
    motorWeight: {
      displayName: "Motor Weight (g)",
      required: false,
      type: { type: "double" },
    },
    motorSerialNumber: {
      displayName: "Motor Serial Number",
      required: false,
      type: { type: "string" },
    },
    parachuteColor: {
      displayName: "Parachute Color",
      required: false,
      type: { type: "string" },
    },
    parachuteSizeMm: {
      displayName: "Parachute Size (mm)",
      required: false,
      type: { type: "double" },
    },
    ballastWeightG: {
      displayName: "Ballast Weight (g)",
      required: false,
      type: { type: "double" },
    },
    tiltAngleDeg: {
      displayName: "Tilt Angle (deg)",
      required: false,
      type: { type: "double" },
    },
    launchTime: {
      displayName: "Launch Time",
      required: false,
      type: { type: "string" },
    },
    windSpeedMs: {
      displayName: "Wind Speed (m/s)",
      required: false,
      type: { type: "double" },
    },
    ejectionTimeSec: {
      displayName: "Ejection Time (s)",
      required: false,
      type: { type: "double" },
    },
    landingTimeSec: {
      displayName: "Landing Time (s)",
      required: false,
      type: { type: "double" },
    },
    altimeterHeightM: {
      displayName: "Altimeter Height (m)",
      required: false,
      type: { type: "double" },
    },
    altimeterNumber: {
      displayName: "Altimeter Number",
      required: false,
      type: { type: "string" },
    },
    comments: {
      displayName: "Comments",
      required: false,
      type: { type: "string" },
    },
  },
});

const createFlightLogImpl = createObjectActionImplementation({
  actionType: createFlightLog,
  objectType: flightLog,
  parameterMapping: {
    flightLogId: "flightLogId",
    rocketId: "rocketId",
    flightName: "flightName",
    simulatedMassG: "simulatedMassG",
    realMassG: "realMassG",
    motorType: "motorType",
    motorWeight: "motorWeight",
    motorSerialNumber: "motorSerialNumber",
    parachuteColor: "parachuteColor",
    parachuteSizeMm: "parachuteSizeMm",
    ballastWeightG: "ballastWeightG",
    tiltAngleDeg: "tiltAngleDeg",
    launchTime: "launchTime",
    windSpeedMs: "windSpeedMs",
    ejectionTimeSec: "ejectionTimeSec",
    landingTimeSec: "landingTimeSec",
    altimeterHeightM: "altimeterHeightM",
    altimeterNumber: "altimeterNumber",
    comments: "comments",
  },
});

// Edit Flight Log
const editFlightLog = actionType({
  apiName: "edit-flight-log",
  displayName: "Edit Flight Log",
  icon: { name: "edit", color: "#7157D9" },
  parameters: {
    flightLog: {
      displayName: "Flight Log",
      required: true,
      type: { type: "object", objectTypeApiName: "flightLog" },
    },
    rocketId: {
      displayName: "Rocket ID",
      required: false,
      type: { type: "string" },
    },
    flightName: {
      displayName: "Flight Name",
      required: false,
      type: { type: "string" },
    },
    simulatedMassG: {
      displayName: "Simulated Mass (g)",
      required: false,
      type: { type: "double" },
    },
    realMassG: {
      displayName: "Real Mass (g)",
      required: false,
      type: { type: "double" },
    },
    motorType: {
      displayName: "Motor Type",
      required: false,
      type: { type: "string" },
    },
    motorWeight: {
      displayName: "Motor Weight (g)",
      required: false,
      type: { type: "double" },
    },
    motorSerialNumber: {
      displayName: "Motor Serial Number",
      required: false,
      type: { type: "string" },
    },
    parachuteColor: {
      displayName: "Parachute Color",
      required: false,
      type: { type: "string" },
    },
    parachuteSizeMm: {
      displayName: "Parachute Size (mm)",
      required: false,
      type: { type: "double" },
    },
    ballastWeightG: {
      displayName: "Ballast Weight (g)",
      required: false,
      type: { type: "double" },
    },
    tiltAngleDeg: {
      displayName: "Tilt Angle (deg)",
      required: false,
      type: { type: "double" },
    },
    launchTime: {
      displayName: "Launch Time",
      required: false,
      type: { type: "string" },
    },
    windSpeedMs: {
      displayName: "Wind Speed (m/s)",
      required: false,
      type: { type: "double" },
    },
    ejectionTimeSec: {
      displayName: "Ejection Time (s)",
      required: false,
      type: { type: "double" },
    },
    landingTimeSec: {
      displayName: "Landing Time (s)",
      required: false,
      type: { type: "double" },
    },
    altimeterHeightM: {
      displayName: "Altimeter Height (m)",
      required: false,
      type: { type: "double" },
    },
    altimeterNumber: {
      displayName: "Altimeter Number",
      required: false,
      type: { type: "string" },
    },
    comments: {
      displayName: "Comments",
      required: false,
      type: { type: "string" },
    },
  },
});

const editFlightLogImpl = modifyObjectActionImplementation({
  actionType: editFlightLog,
  objectType: flightLog,
  primaryKeyParameter: "flightLog",
  parameterMapping: {
    rocketId: "rocketId",
    flightName: "flightName",
    simulatedMassG: "simulatedMassG",
    realMassG: "realMassG",
    motorType: "motorType",
    motorWeight: "motorWeight",
    motorSerialNumber: "motorSerialNumber",
    parachuteColor: "parachuteColor",
    parachuteSizeMm: "parachuteSizeMm",
    ballastWeightG: "ballastWeightG",
    tiltAngleDeg: "tiltAngleDeg",
    launchTime: "launchTime",
    windSpeedMs: "windSpeedMs",
    ejectionTimeSec: "ejectionTimeSec",
    landingTimeSec: "landingTimeSec",
    altimeterHeightM: "altimeterHeightM",
    altimeterNumber: "altimeterNumber",
    comments: "comments",
  },
});

// Delete Flight Log
const deleteFlightLog = actionType({
  apiName: "delete-flight-log",
  displayName: "Delete Flight Log",
  icon: { name: "trash", color: "#DB3737" },
  parameters: {
    flightLog: {
      displayName: "Flight Log",
      required: true,
      type: { type: "object", objectTypeApiName: "flightLog" },
    },
  },
});

const deleteFlightLogImpl = deleteObjectActionImplementation({
  actionType: deleteFlightLog,
  objectType: flightLog,
  primaryKeyParameter: "flightLog",
});

// Create Rocket
const createRocket = actionType({
  apiName: "create-rocket",
  displayName: "Create Rocket",
  icon: { name: "plus", color: "#0F9960" },
  parameters: {
    rocketId: {
      displayName: "Rocket ID",
      required: true,
      type: { type: "string" },
    },
    rocketName: {
      displayName: "Rocket Name",
      required: true,
      type: { type: "string" },
    },
    rocketDescription: {
      displayName: "Description",
      required: false,
      type: { type: "string" },
    },
  },
});

const createRocketImpl = createObjectActionImplementation({
  actionType: createRocket,
  objectType: rocket,
  parameterMapping: {
    rocketId: "rocketId",
    rocketName: "rocketName",
    rocketDescription: "rocketDescription",
  },
});

// Edit Rocket
const editRocket = actionType({
  apiName: "edit-rocket",
  displayName: "Edit Rocket",
  icon: { name: "edit", color: "#D9822B" },
  parameters: {
    rocket: {
      displayName: "Rocket",
      required: true,
      type: { type: "object", objectTypeApiName: "rocket" },
    },
    rocketName: {
      displayName: "Rocket Name",
      required: false,
      type: { type: "string" },
    },
    rocketDescription: {
      displayName: "Description",
      required: false,
      type: { type: "string" },
    },
  },
});

const editRocketImpl = modifyObjectActionImplementation({
  actionType: editRocket,
  objectType: rocket,
  primaryKeyParameter: "rocket",
  parameterMapping: {
    rocketName: "rocketName",
    rocketDescription: "rocketDescription",
  },
});

// Delete Rocket
const deleteRocket = actionType({
  apiName: "delete-rocket",
  displayName: "Delete Rocket",
  icon: { name: "trash", color: "#DB3737" },
  parameters: {
    rocket: {
      displayName: "Rocket",
      required: true,
      type: { type: "object", objectTypeApiName: "rocket" },
    },
  },
});

const deleteRocketImpl = deleteObjectActionImplementation({
  actionType: deleteRocket,
  objectType: rocket,
  primaryKeyParameter: "rocket",
});

// Add Part to Rocket
const addRocketPart = actionType({
  apiName: "add-rocket-part",
  displayName: "Add Rocket Part",
  icon: { name: "plus", color: "#0F9960" },
  parameters: {
    partId: {
      displayName: "Part ID",
      required: true,
      type: { type: "string" },
    },
    partName: {
      displayName: "Part Name",
      required: true,
      type: { type: "string" },
    },
    partType: {
      displayName: "Part Type",
      required: true,
      type: { type: "string" },
    },
    lengthMm: {
      displayName: "Length (mm)",
      required: true,
      type: { type: "double" },
    },
    diameterMm: {
      displayName: "Diameter (mm)",
      required: true,
      type: { type: "double" },
    },
    sortOrder: {
      displayName: "Sort Order",
      required: true,
      type: { type: "integer" },
    },
    rocketId: {
      displayName: "Rocket ID",
      required: true,
      type: { type: "string" },
    },
    material: {
      displayName: "Material",
      required: false,
      type: { type: "string" },
    },
    massGrams: {
      displayName: "Mass (g)",
      required: false,
      type: { type: "double" },
    },
    finShape: {
      displayName: "Fin Shape",
      required: false,
      type: { type: "string" },
    },
    finRootChordMm: {
      displayName: "Fin Root Chord (mm)",
      required: false,
      type: { type: "double" },
    },
    finTipChordMm: {
      displayName: "Fin Tip Chord (mm)",
      required: false,
      type: { type: "double" },
    },
    finSpanMm: {
      displayName: "Fin Span (mm)",
      required: false,
      type: { type: "double" },
    },
    finSweepMm: {
      displayName: "Fin Sweep (mm)",
      required: false,
      type: { type: "double" },
    },
    finCount: {
      displayName: "Fin Count",
      required: false,
      type: { type: "integer" },
    },
    innerDiameterMm: {
      displayName: "Inner Diameter (mm)",
      required: false,
      type: { type: "double" },
    },
    thicknessMm: {
      displayName: "Thickness (mm)",
      required: false,
      type: { type: "double" },
    },
    noseShape: {
      displayName: "Nose Shape",
      required: false,
      type: { type: "string" },
    },
    noseShapeParam: {
      displayName: "Nose Shape Parameter",
      required: false,
      type: { type: "double" },
    },
    positionMm: {
      displayName: "Position (mm)",
      required: false,
      type: { type: "double" },
    },
    positionReference: {
      displayName: "Position Reference",
      required: false,
      type: { type: "string" },
    },
    finMountType: {
      displayName: "Fin Mount Type",
      required: false,
      type: { type: "string" },
    },
    finTabLengthMm: {
      displayName: "Fin Tab Length (mm)",
      required: false,
      type: { type: "double" },
    },
    finTabHeightMm: {
      displayName: "Fin Tab Height (mm)",
      required: false,
      type: { type: "double" },
    },
    ballastMassGrams: {
      displayName: "Ballast Mass (g)",
      required: false,
      type: { type: "double" },
    },
  },
});

const addRocketPartImpl = createObjectActionImplementation({
  actionType: addRocketPart,
  objectType: rocketPart,
  parameterMapping: {
    partId: "partId",
    partName: "partName",
    partType: "partType",
    lengthMm: "lengthMm",
    diameterMm: "diameterMm",
    sortOrder: "sortOrder",
    rocketId: "rocketId",
    material: "material",
    massGrams: "massGrams",
    finShape: "finShape",
    finRootChordMm: "finRootChordMm",
    finTipChordMm: "finTipChordMm",
    finSpanMm: "finSpanMm",
    finSweepMm: "finSweepMm",
    finCount: "finCount",
    innerDiameterMm: "innerDiameterMm",
    thicknessMm: "thicknessMm",
    noseShape: "noseShape",
    noseShapeParam: "noseShapeParam",
    positionMm: "positionMm",
    positionReference: "positionReference",
    finMountType: "finMountType",
    finTabLengthMm: "finTabLengthMm",
    finTabHeightMm: "finTabHeightMm",
    ballastMassGrams: "ballastMassGrams",
  },
});

// Edit Rocket Part
const editRocketPart = actionType({
  apiName: "edit-rocket-part",
  displayName: "Edit Rocket Part",
  icon: { name: "edit", color: "#D9822B" },
  parameters: {
    rocketPart: {
      displayName: "Rocket Part",
      required: true,
      type: { type: "object", objectTypeApiName: "rocketPart" },
    },
    partName: {
      displayName: "Part Name",
      required: false,
      type: { type: "string" },
    },
    partType: {
      displayName: "Part Type",
      required: false,
      type: { type: "string" },
    },
    lengthMm: {
      displayName: "Length (mm)",
      required: false,
      type: { type: "double" },
    },
    diameterMm: {
      displayName: "Diameter (mm)",
      required: false,
      type: { type: "double" },
    },
    sortOrder: {
      displayName: "Sort Order",
      required: false,
      type: { type: "integer" },
    },
    material: {
      displayName: "Material",
      required: false,
      type: { type: "string" },
    },
    massGrams: {
      displayName: "Mass (g)",
      required: false,
      type: { type: "double" },
    },
    finShape: {
      displayName: "Fin Shape",
      required: false,
      type: { type: "string" },
    },
    finRootChordMm: {
      displayName: "Fin Root Chord (mm)",
      required: false,
      type: { type: "double" },
    },
    finTipChordMm: {
      displayName: "Fin Tip Chord (mm)",
      required: false,
      type: { type: "double" },
    },
    finSpanMm: {
      displayName: "Fin Span (mm)",
      required: false,
      type: { type: "double" },
    },
    finSweepMm: {
      displayName: "Fin Sweep (mm)",
      required: false,
      type: { type: "double" },
    },
    finCount: {
      displayName: "Fin Count",
      required: false,
      type: { type: "integer" },
    },
    innerDiameterMm: {
      displayName: "Inner Diameter (mm)",
      required: false,
      type: { type: "double" },
    },
    thicknessMm: {
      displayName: "Thickness (mm)",
      required: false,
      type: { type: "double" },
    },
    noseShape: {
      displayName: "Nose Shape",
      required: false,
      type: { type: "string" },
    },
    noseShapeParam: {
      displayName: "Nose Shape Parameter",
      required: false,
      type: { type: "double" },
    },
    positionMm: {
      displayName: "Position (mm)",
      required: false,
      type: { type: "double" },
    },
    positionReference: {
      displayName: "Position Reference",
      required: false,
      type: { type: "string" },
    },
    finMountType: {
      displayName: "Fin Mount Type",
      required: false,
      type: { type: "string" },
    },
    finTabLengthMm: {
      displayName: "Fin Tab Length (mm)",
      required: false,
      type: { type: "double" },
    },
    finTabHeightMm: {
      displayName: "Fin Tab Height (mm)",
      required: false,
      type: { type: "double" },
    },
    ballastMassGrams: {
      displayName: "Ballast Mass (g)",
      required: false,
      type: { type: "double" },
    },
  },
});

const editRocketPartImpl = modifyObjectActionImplementation({
  actionType: editRocketPart,
  objectType: rocketPart,
  primaryKeyParameter: "rocketPart",
  parameterMapping: {
    partName: "partName",
    partType: "partType",
    lengthMm: "lengthMm",
    diameterMm: "diameterMm",
    sortOrder: "sortOrder",
    material: "material",
    massGrams: "massGrams",
    finShape: "finShape",
    finRootChordMm: "finRootChordMm",
    finTipChordMm: "finTipChordMm",
    finSpanMm: "finSpanMm",
    finSweepMm: "finSweepMm",
    finCount: "finCount",
    innerDiameterMm: "innerDiameterMm",
    thicknessMm: "thicknessMm",
    noseShape: "noseShape",
    noseShapeParam: "noseShapeParam",
    positionMm: "positionMm",
    positionReference: "positionReference",
    finMountType: "finMountType",
    finTabLengthMm: "finTabLengthMm",
    finTabHeightMm: "finTabHeightMm",
    ballastMassGrams: "ballastMassGrams",
  },
});

// Delete Rocket Part
const deleteRocketPart = actionType({
  apiName: "delete-rocket-part",
  displayName: "Delete Rocket Part",
  icon: { name: "trash", color: "#DB3737" },
  parameters: {
    rocketPart: {
      displayName: "Rocket Part",
      required: true,
      type: { type: "object", objectTypeApiName: "rocketPart" },
    },
  },
});

const deleteRocketPartImpl = deleteObjectActionImplementation({
  actionType: deleteRocketPart,
  objectType: rocketPart,
  primaryKeyParameter: "rocketPart",
});

// ─── Ontology Export ────────────────────────────────────────────────────────

export const ontologyDefinition = ontology({
  actionTypes: [
    createFlightLogImpl,
    editFlightLogImpl,
    deleteFlightLogImpl,
    createRocketImpl,
    editRocketImpl,
    deleteRocketImpl,
    addRocketPartImpl,
    editRocketPartImpl,
    deleteRocketPartImpl,
  ],
  objectTypes: [rocket, rocketPart, rocketTrial, flightLog],
  linkTypes: [rocketToRocketParts, rocketToFlightLogs],
  queryTypes: [predictRocketLaunch],
});
