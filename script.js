const SUPABASE_URL = "https://rbsxnxmmondbvdcjwixd.supabase.co";
const SUPABASE_KEY = "sb_publishable_cqYc9Qoy0VPw6H-4jeXbCQ_w4J5qiUX";

// Adjust this threshold (in cm) to match your door frame vs. open door distance
const DOOR_OPEN_THRESHOLD_CM = 15;
const POLL_INTERVAL_MS = 2500;

const headers = {
  "apikey": SUPABASE_KEY,
  "Authorization": `Bearer ${SUPABASE_KEY}`,
  "Content-Type": "application/json",
  "Prefer": "return=representation"
};

const tempEl = document.getElementById("temp-value");
const humidityEl = document.getElementById("humidity-value");
const doorEl = document.getElementById("door-value");
const distanceEl = document.getElementById("distance-value");
const tempTimeEl = document.getElementById("temp-time");
const statusTextEl = document.getElementById("status-text");
const lightStateTextEl = document.getElementById("light-state-text");
const armedStatusTextEl = document.getElementById("armed-status-text");
const badgeEl = document.getElementById("connection-badge");

const btnLightOn = document.getElementById("btn-light-on");
const btnLightOff = document.getElementById("btn-light-off");
const btnArmDoor = document.getElementById("btn-arm-door");

let controlState = {
  id: 1,
  light_on: false,
  arm_on_door_open: false
};

let lastDoorWasOpen = false;

function isDoorOpen(distanceCm) {
  if (typeof distanceCm !== "number" || Number.isNaN(distanceCm)) {
    return false;
  }
  return distanceCm > DOOR_OPEN_THRESHOLD_CM;
}

function renderControlUI() {
  lightStateTextEl.textContent = `Current state: ${controlState.light_on ? "ON" : "OFF"}`;

  if (controlState.arm_on_door_open) {
    armedStatusTextEl.textContent =
      "ARMED — waiting for the door to open once, then the light will turn ON automatically.";
    btnArmDoor.textContent = "Armed (Click to Cancel)";
    btnArmDoor.classList.add("is-armed");
    badgeEl.textContent = "Door Armed";
    badgeEl.classList.add("armed");
  } else {
    armedStatusTextEl.textContent =
      "Disarmed — push the button to turn the light ON after the first time the door opens.";
    btnArmDoor.textContent = "Arm for Next Door Open";
    btnArmDoor.classList.remove("is-armed");
    badgeEl.textContent = "Live";
    badgeEl.classList.remove("armed");
  }
}

async function fetchLatestSensorData() {
  const url = `${SUPABASE_URL}/rest/v1/sensor_data?select=*&order=id.desc&limit=1`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`sensor_data fetch failed (${res.status})`);
  }
  const rows = await res.json();
  if (!rows.length) return null;
  return rows[0];
}

async function fetchControlState() {
  const url = `${SUPABASE_URL}/rest/v1/light_control?id=eq.1&select=*`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`light_control fetch failed (${res.status})`);
  }
  const rows = await res.json();
  if (rows.length > 0) {
    controlState = rows[0];
    renderControlUI();
  }
}

async function patchControlState(patchObj) {
  const url = `${SUPABASE_URL}/rest/v1/light_control?id=eq.1`;
  const res = await fetch(url, {
    method: "PATCH",
    headers,
    body: JSON.stringify(patchObj)
  });
  if (!res.ok) {
    throw new Error(`light_control update failed (${res.status})`);
  }
  const rows = await res.json();
  if (rows.length > 0) {
    controlState = rows[0];
    renderControlUI();
  }
}

async function handleDoorTriggerIfNeeded(distanceCm) {
  const doorOpenNow = isDoorOpen(distanceCm);
  // Trigger only on the transition from closed/not-open to open while armed
  const justOpened = doorOpenNow && !lastDoorWasOpen;
  lastDoorWasOpen = doorOpenNow;

  if (controlState.arm_on_door_open && justOpened) {
    await patchControlState({
      light_on: true,
      arm_on_door_open: false
    });
    statusTextEl.textContent = "Door opened while armed — Light turned ON automatically!";
  }
}

function renderSensorRow(row) {
  if (!row) return;

  if (typeof row.temperature === "number" && !Number.isNaN(row.temperature)) {
    tempEl.textContent = `${row.temperature.toFixed(1)} °C`;
  }
  if (typeof row.humidity === "number" && !Number.isNaN(row.humidity)) {
    humidityEl.textContent = `${row.humidity.toFixed(1)} %`;
  }

  const dist = Number(row.distance);
  if (!Number.isNaN(dist)) {
    const open = isDoorOpen(dist);
    doorEl.textContent = open ? "OPEN" : "CLOSED";
    distanceEl.textContent = `Distance: ${dist.toFixed(1)} cm`;
  } else {
    doorEl.textContent = "NO READING";
    distanceEl.textContent = "Distance: -- cm";
  }

  const timestamp = row.created_at || row.timestamp;
  if (timestamp) {
    tempTimeEl.textContent = `Last update: ${new Date(timestamp).toLocaleTimeString()}`;
  } else {
    tempTimeEl.textContent = `Row #${row.id ?? "latest"}`;
  }
}

async function refreshAll() {
  try {
    await fetchControlState();
    const latest = await fetchLatestSensorData();
    if (latest) {
      renderSensorRow(latest);
      await handleDoorTriggerIfNeeded(Number(latest.distance));
    }
    statusTextEl.textContent = `Synced with Supabase at ${new Date().toLocaleTimeString()}`;
  } catch (err) {
    console.error(err);
    statusTextEl.textContent = `Sync error: ${err.message}`;
  }
}

btnLightOn.addEventListener("click", async () => {
  try {
    await patchControlState({ light_on: true });
  } catch (err) {
    statusTextEl.textContent = `Failed to turn light ON: ${err.message}`;
  }
});

btnLightOff.addEventListener("click", async () => {
  try {
    await patchControlState({ light_on: false });
  } catch (err) {
    statusTextEl.textContent = `Failed to turn light OFF: ${err.message}`;
  }
});

btnArmDoor.addEventListener("click", async () => {
  try {
    const nextArmed = !controlState.arm_on_door_open;
    await patchControlState({ arm_on_door_open: nextArmed });
  } catch (err) {
    statusTextEl.textContent = `Failed to toggle arm state: ${err.message}`;
  }
});

refreshAll();
setInterval(refreshAll, POLL_INTERVAL_MS);
