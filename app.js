const worldCanvas = document.getElementById("world");
const worldCtx = worldCanvas.getContext("2d");
const historyCanvas = document.getElementById("history");
const historyCtx = historyCanvas.getContext("2d");

const toggleRunBtn = document.getElementById("toggleRun");
const stepOnceBtn = document.getElementById("stepOnce");
const resetBtn = document.getElementById("resetSim");
const speedRange = document.getElementById("speedRange");
const residentRange = document.getElementById("residentRange");

const statEls = {
  step: document.getElementById("stepValue"),
  vitality: document.getElementById("vitalityValue"),
  satisfaction: document.getElementById("satisfactionValue"),
  activeShops: document.getElementById("activeShopsValue")
};

const WORLD = {
  width: worldCanvas.width,
  height: worldCanvas.height
};

const LOCATIONS = [
  { id: "home-nw", type: "home", x: 110, y: 110, radius: 54, label: "北区住房" },
  { id: "home-ne", type: "home", x: 600, y: 120, radius: 54, label: "东区住房" },
  { id: "home-sw", type: "home", x: 150, y: 380, radius: 54, label: "南区住房" },
  { id: "park", type: "park", x: 360, y: 230, radius: 76, label: "公共空间" },
  { id: "shop-west", type: "shop", x: 270, y: 120, radius: 44, label: "西侧商铺" },
  { id: "shop-east", type: "shop", x: 495, y: 350, radius: 44, label: "东侧商铺" }
];

const SHOP_IDS = LOCATIONS.filter((location) => location.type === "shop").map((location) => location.id);
const HOME_IDS = LOCATIONS.filter((location) => location.type === "home").map((location) => location.id);

let sim = null;
let animationHandle = null;
let lastTick = 0;

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function choice(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function makeResident(index) {
  const homeId = choice(HOME_IDS);
  const home = getLocation(homeId);
  return {
    id: index,
    homeId,
    locationId: homeId,
    targetId: "park",
    x: home.x + randomBetween(-18, 18),
    y: home.y + randomBetween(-18, 18),
    sociability: randomBetween(0.35, 1),
    budget: randomBetween(0.6, 1.4),
    satisfaction: randomBetween(45, 65),
    familiarity: {},
    shopVisits: 0,
    interactions: 0
  };
}

function getLocation(id) {
  return LOCATIONS.find((location) => location.id === id);
}

function initSimulation(residentCount) {
  const shops = Object.fromEntries(
    SHOP_IDS.map((id) => [
      id,
      {
        id,
        profit: 14,
        activity: 40,
        open: true,
        lowProfitSteps: 0
      }
    ])
  );

  return {
    step: 0,
    residents: Array.from({ length: residentCount }, (_, index) => makeResident(index)),
    shops,
    history: [],
    metrics: {
      vitality: 0,
      avgSatisfaction: 0,
      activeShops: SHOP_IDS.length
    }
  };
}

function chooseTarget(resident) {
  const parkScore = 12 + resident.sociability * 16;
  const homeScore = 8 + (72 - resident.satisfaction) * 0.12;
  const shopScores = SHOP_IDS.map((shopId) => {
    const shop = sim.shops[shopId];
    const familiarity = resident.familiarity[shopId] || 0;
    return {
      id: shopId,
      score: (shop.open ? 18 : 3) + shop.activity * 0.35 + resident.budget * 10 + familiarity * 0.5
    };
  });

  const options = [
    { id: resident.homeId, score: homeScore },
    { id: "park", score: parkScore },
    ...shopScores
  ].sort((a, b) => b.score - a.score);

  const best = options[0];
  const second = options[1];
  return Math.random() < 0.78 ? best.id : second.id;
}

function moveResident(resident) {
  if (resident.targetId === resident.locationId && Math.random() < 0.15) {
    resident.targetId = chooseTarget(resident);
  }

  const target = getLocation(resident.targetId);
  const dx = target.x - resident.x;
  const dy = target.y - resident.y;
  const distance = Math.hypot(dx, dy);
  const speed = 1.4 + resident.sociability * 1.1;

  if (distance < target.radius * 0.35) {
    resident.locationId = target.id;
    resident.targetId = chooseTarget(resident);
    return;
  }

  resident.x += (dx / distance) * speed;
  resident.y += (dy / distance) * speed;
}

function applyInteractions() {
  const grouped = new Map();
  for (const resident of sim.residents) {
    if (!grouped.has(resident.locationId)) {
      grouped.set(resident.locationId, []);
    }
    grouped.get(resident.locationId).push(resident);
  }

  let totalInteractions = 0;
  let totalTransactions = 0;

  for (const [locationId, residents] of grouped.entries()) {
    const location = getLocation(locationId);
    if (!location) {
      continue;
    }

    if (location.type === "park" || location.type === "home") {
      const boost = residents.length > 1 ? (residents.length - 1) * 0.45 : 0;
      for (const resident of residents) {
        resident.interactions += boost;
        resident.satisfaction = clamp(resident.satisfaction + boost * resident.sociability * 0.35, 0, 100);
      }
      totalInteractions += residents.length * boost;
    }

    if (location.type === "shop") {
      const shop = sim.shops[locationId];
      let shopTransactions = 0;

      for (const resident of residents) {
        if (!shop.open) {
          resident.satisfaction = clamp(resident.satisfaction - 0.6, 0, 100);
          continue;
        }

        const spendChance = 0.4 + resident.budget * 0.22;
        if (Math.random() < spendChance) {
          resident.shopVisits += 1;
          resident.familiarity[locationId] = (resident.familiarity[locationId] || 0) + 1;
          resident.satisfaction = clamp(resident.satisfaction + 1.8, 0, 100);
          shopTransactions += 1;
        } else {
          resident.satisfaction = clamp(resident.satisfaction - 0.15, 0, 100);
        }
      }

      shop.profit += shopTransactions * 1.8 - 1.6;
      shop.activity = clamp(shop.activity * 0.85 + shopTransactions * 6, 0, 100);
      totalTransactions += shopTransactions;
    }
  }

  return { totalInteractions, totalTransactions };
}

function updateShops() {
  for (const shopId of SHOP_IDS) {
    const shop = sim.shops[shopId];
    shop.profit *= 0.96;

    if (shop.profit < 6) {
      shop.lowProfitSteps += 1;
    } else {
      shop.lowProfitSteps = Math.max(0, shop.lowProfitSteps - 1);
    }

    if (shop.lowProfitSteps >= 8) {
      shop.open = false;
      shop.activity = clamp(shop.activity - 4, 0, 100);
    }

    if (!shop.open && shop.activity > 24) {
      shop.open = true;
      shop.lowProfitSteps = 3;
    }

    if (!shop.open) {
      shop.activity = clamp(shop.activity + 1.4, 0, 100);
    }
  }
}

function decayResidents() {
  for (const resident of sim.residents) {
    resident.satisfaction = clamp(resident.satisfaction - 0.22, 0, 100);
  }
}

function updateMetrics(interactionData) {
  const avgSatisfaction =
    sim.residents.reduce((sum, resident) => sum + resident.satisfaction, 0) / sim.residents.length;
  const activeShops = SHOP_IDS.filter((shopId) => sim.shops[shopId].open).length;
  const vitality = clamp(
    interactionData.totalTransactions * 4 +
      interactionData.totalInteractions * 0.6 +
      avgSatisfaction * 0.35 +
      activeShops * 12,
    0,
    100
  );

  sim.metrics = {
    vitality,
    avgSatisfaction,
    activeShops
  };

  sim.history.push({
    step: sim.step,
    vitality,
    avgSatisfaction,
    activeShops
  });

  if (sim.history.length > 90) {
    sim.history.shift();
  }
}

function tick() {
  sim.step += 1;
  for (const resident of sim.residents) {
    moveResident(resident);
  }
  const interactionData = applyInteractions();
  updateShops();
  decayResidents();
  updateMetrics(interactionData);
  render();
}

function drawLocation(location) {
  if (location.type === "home") {
    worldCtx.fillStyle = "#d9c7a8";
  } else if (location.type === "park") {
    worldCtx.fillStyle = "#b6d7a8";
  } else {
    const shop = sim.shops[location.id];
    worldCtx.fillStyle = shop.open ? "#2f7f73" : "#9aa9a4";
  }

  worldCtx.beginPath();
  worldCtx.arc(location.x, location.y, location.radius, 0, Math.PI * 2);
  worldCtx.fill();

  worldCtx.fillStyle = "rgba(29, 42, 51, 0.9)";
  worldCtx.font = "14px Segoe UI";
  worldCtx.textAlign = "center";
  worldCtx.fillText(location.label, location.x, location.y + 4);
}

function drawResidents() {
  for (const resident of sim.residents) {
    const tone = Math.floor(90 + resident.satisfaction * 1.2);
    worldCtx.fillStyle = `rgb(${clamp(tone + 70, 0, 255)} 95 72)`;
    worldCtx.beginPath();
    worldCtx.arc(resident.x, resident.y, 5, 0, Math.PI * 2);
    worldCtx.fill();
  }
}

function drawConnections() {
  const parkResidents = sim.residents.filter((resident) => resident.locationId === "park");
  if (parkResidents.length < 2) {
    return;
  }

  worldCtx.strokeStyle = "rgba(195, 95, 63, 0.18)";
  worldCtx.lineWidth = 1;
  worldCtx.beginPath();
  for (let i = 0; i < parkResidents.length - 1; i += 1) {
    const a = parkResidents[i];
    const b = parkResidents[i + 1];
    worldCtx.moveTo(a.x, a.y);
    worldCtx.lineTo(b.x, b.y);
  }
  worldCtx.stroke();
}

function renderWorld() {
  worldCtx.clearRect(0, 0, WORLD.width, WORLD.height);

  worldCtx.fillStyle = "rgba(255, 255, 255, 0.28)";
  for (let x = 0; x < WORLD.width; x += 40) {
    worldCtx.fillRect(x, 0, 1, WORLD.height);
  }
  for (let y = 0; y < WORLD.height; y += 40) {
    worldCtx.fillRect(0, y, WORLD.width, 1);
  }

  drawConnections();
  LOCATIONS.forEach(drawLocation);
  drawResidents();
}

function drawHistory() {
  historyCtx.clearRect(0, 0, historyCanvas.width, historyCanvas.height);
  historyCtx.fillStyle = "rgba(255, 255, 255, 0.45)";
  historyCtx.fillRect(0, 0, historyCanvas.width, historyCanvas.height);

  if (sim.history.length < 2) {
    return;
  }

  const series = [
    { key: "vitality", color: "#c35f3f" },
    { key: "avgSatisfaction", color: "#2f7f73" }
  ];

  for (const line of series) {
    historyCtx.strokeStyle = line.color;
    historyCtx.lineWidth = 2;
    historyCtx.beginPath();

    sim.history.forEach((point, index) => {
      const x = (index / (sim.history.length - 1)) * (historyCanvas.width - 20) + 10;
      const y = historyCanvas.height - 18 - (point[line.key] / 100) * (historyCanvas.height - 34);
      if (index === 0) {
        historyCtx.moveTo(x, y);
      } else {
        historyCtx.lineTo(x, y);
      }
    });

    historyCtx.stroke();
  }

  historyCtx.fillStyle = "#5c6a72";
  historyCtx.font = "12px Segoe UI";
  historyCtx.fillText("活力", 12, 14);
  historyCtx.fillText("满意度", 52, 14);
}

function renderStats() {
  statEls.step.textContent = sim.step;
  statEls.vitality.textContent = sim.metrics.vitality.toFixed(0);
  statEls.satisfaction.textContent = sim.metrics.avgSatisfaction.toFixed(0);
  statEls.activeShops.textContent = sim.metrics.activeShops;
}

function render() {
  renderWorld();
  drawHistory();
  renderStats();
}

function loop(timestamp) {
  if (!lastTick) {
    lastTick = timestamp;
  }

  const interval = 1050 - Number(speedRange.value) * 75;
  if (timestamp - lastTick >= interval) {
    tick();
    lastTick = timestamp;
  }

  animationHandle = requestAnimationFrame(loop);
}

function start() {
  if (animationHandle) {
    return;
  }
  toggleRunBtn.textContent = "暂停";
  lastTick = 0;
  animationHandle = requestAnimationFrame(loop);
}

function stop() {
  if (!animationHandle) {
    return;
  }
  cancelAnimationFrame(animationHandle);
  animationHandle = null;
  toggleRunBtn.textContent = "开始";
}

function reset() {
  stop();
  sim = initSimulation(Number(residentRange.value));
  render();
}

toggleRunBtn.addEventListener("click", () => {
  if (animationHandle) {
    stop();
  } else {
    start();
  }
});

stepOnceBtn.addEventListener("click", () => {
  stop();
  tick();
});

resetBtn.addEventListener("click", reset);
residentRange.addEventListener("change", reset);

sim = initSimulation(Number(residentRange.value));
render();
