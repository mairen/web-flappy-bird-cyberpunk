// ─────────────────────────────────────────
//  CYBER FLAP — Game Engine
// ─────────────────────────────────────────
const canvas = document.getElementById('gameCanvas');
canvas.width  = 400;
canvas.height = 600;

// Three.js setup
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x050510, 0.002);

const camera = new THREE.PerspectiveCamera(60, canvas.width / canvas.height, 0.1, 1000);
// Position camera to look down the "street"
camera.position.set(-300, 300, 300);
// Camera lookAt will be updated in loop

const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false });
renderer.setSize(canvas.width, canvas.height);
renderer.setClearColor(0x050510, 1);

// Lighting
const ambientLight = new THREE.AmbientLight(0xffffff, 4.0);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0xff00aa, 3.0);
dirLight.position.set(-100, 500, 200);
scene.add(dirLight);

const dirLight2 = new THREE.DirectionalLight(0x00f5ff, 3.0);
dirLight2.position.set(100, 500, 200);
scene.add(dirLight2);

// UI refs
const scoreValueEl  = document.getElementById('score-value');
const startScreen   = document.getElementById('start-screen');
const gameOverScreen= document.getElementById('game-over-screen');
const finalScoreEl  = document.getElementById('final-score');
const bestScoreEl   = document.getElementById('best-score');
document.getElementById('start-btn').addEventListener('click', startGame);
document.getElementById('restart-btn').addEventListener('click', resetGame);

// ── State ──────────────────────────────────
const STATE = { START: 0, PLAYING: 1, GAMEOVER: 2 };
let state = STATE.START;
let score = 0;
let best  = parseInt(localStorage.getItem('cyberFlapBest') || '0');
let frames = 0;
let pipes = [];
let rainDrops = [];
let glitchTimer = 0;

// ── Assets ─────────────────────────────────
const assets = {};
const toLoad = {
    bgFar:    'assets/bg_far.png',
    bgNear:   'assets/bg_near.png',
    drone:    'assets/drone.png',
    building: 'assets/building.png'
};

let loadedCount = 0;
const totalAssets = Object.keys(toLoad).length;
let assetsReady = false;

for (const [key, src] of Object.entries(toLoad)) {
    const img = new Image();
    img.onload  = () => { loadedCount++; if (loadedCount === totalAssets) assetsReady = true; };
    img.onerror = () => { loadedCount++; if (loadedCount === totalAssets) assetsReady = true; };
    img.src = src;
    assets[key] = img;
}

// ── Parallax layers ────────────────────────
const layers = [
    { img: 'bgFar',  x: 0, speed: 0.3, y: 0,   h: 600 },
    { img: 'bgNear', x: 0, speed: 0.7, y: 100, h: 500 }
];

// ── Bird / Drone ────────────────────────────
// Three.js Drone Object
const droneGroup = new THREE.Group();
const droneGeo = new THREE.BoxGeometry(36, 16, 24);
const droneMat = new THREE.MeshPhongMaterial({ color: 0x111111, emissive: 0x002222 });
const droneMesh = new THREE.Mesh(droneGeo, droneMat);

const droneEdges = new THREE.EdgesGeometry(droneGeo);
const droneEdgeLines = new THREE.LineSegments(droneEdges, new THREE.LineBasicMaterial({ color: 0x00f5ff }));
droneGroup.add(droneMesh);
droneGroup.add(droneEdgeLines);

const droneGlowLight = new THREE.PointLight(0x00f5ff, 0, 100);
droneGlowLight.position.set(0, -15, 0);
droneGroup.add(droneGlowLight);

scene.add(droneGroup);

const bird = {
    // We map logic X/Y directly. Note: In 2D, Y increases downwards.
    // We keep internal logic Y down, but render it mapped to 3D Y up.
    x: 0, y: 300,
    vy: 0,
    gravity: 0.12,
    jump: -3.8,
    w: 36, h: 16,
    rotation: 0,
    thrusterGlow: 0,

    update() {
        if (state !== STATE.PLAYING) return;
        this.vy += this.gravity;
        this.y  += this.vy;
        this.rotation = Math.min(0.5, Math.max(-0.4, this.vy * 0.08));
        this.thrusterGlow = Math.max(0, this.thrusterGlow - 0.05);

        if (this.y - this.h/2 < 0)  { this.y = this.h/2; this.vy = 0; }
        if (this.y + this.h/2 > canvas.height) { gameOver(); }
    },

    flap() {
        this.vy = this.jump;
        this.thrusterGlow = 1;
        spawnThrusterParticles();
    },

    draw() {
        // Map 2D logic coords to 3D world coords
        // 2D: (x: 0 to 400, y: 0 to 600)
        // 3D: We'll put drone at z=0. Origin is at center roughly.
        // Let's translate:
        // Logic X is 90. Logic Y is 300.
        // We'll set drone at x = -50, y = 300 - logicY
        droneGroup.position.set(0, canvas.height/2 - this.y + 300, 50);

        // Negative rotation because 3D Y is up, 2D Y is down
        droneGroup.rotation.z = -this.rotation; droneGroup.rotation.y = -0.2; droneGroup.rotation.x = 0.1;

        droneGlowLight.intensity = this.thrusterGlow * 2;
    },

    reset() {
        this.y  = 300;
        this.vy = 0;
        this.rotation = 0;
        this.thrusterGlow = 0;
    }
};

// ── Particles ───────────────────────────────
let particles = [];
const particleGeo = new THREE.BoxGeometry(4, 4, 4);

function spawnThrusterParticles() {
    for (let i = 0; i < 8; i++) {
        const color = Math.random() > 0.5 ? 0x00f5ff : 0xff00aa;
        const mat = new THREE.MeshBasicMaterial({ color: color, transparent: true });
        const mesh = new THREE.Mesh(particleGeo, mat);

        const px = bird.x + (Math.random() - 0.5) * 20;
        const py = canvas.height/2 - (bird.y + 12) + 300;
        mesh.position.set(px, py, 0);
        scene.add(mesh);

        particles.push({
            mesh: mesh,
            vx: (Math.random() - 0.5) * 1.5,
            vy: -(Math.random() * 2 + 1), // moving down in 3D
            life: 1
        });
    }
}
function spawnExplosion(x, y) {
    const colors = [0xff00aa, 0x00f5ff, 0xffdd00, 0xffffff];
    for (let i = 0; i < 30; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = Math.random() * 4 + 1;

        const color = colors[Math.floor(Math.random() * colors.length)];
        const mat = new THREE.MeshBasicMaterial({ color: color, transparent: true });
        const mesh = new THREE.Mesh(particleGeo, mat);

        const px = x;
        const py = canvas.height/2 - y + 300;
        mesh.position.set(px, py, 0);
        scene.add(mesh);

        particles.push({
            mesh: mesh,
            vx: Math.cos(ang) * spd,
            vy: -Math.sin(ang) * spd, // map to 3D Y
            life: 1
        });
    }
}
function updateParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.mesh.position.x += p.vx;
        p.mesh.position.y += p.vy;
        p.life -= 0.035;
        p.mesh.material.opacity = p.life;
        p.mesh.scale.set(p.life, p.life, p.life);

        if (p.life <= 0) {
            scene.remove(p.mesh);
            p.mesh.material.dispose();
            particles.splice(i, 1);
        }
    }
}

// ── Rain ────────────────────────────────────
let rainPoints;
function initRain() {
    const rainGeo = new THREE.BufferGeometry();
    const rainCount = 1000;
    const positions = new Float32Array(rainCount * 3);
    for(let i=0;i<rainCount;i++) {
        positions[i*3] = Math.random() * 800 - 400; // x
        positions[i*3+1] = Math.random() * 800; // y
        positions[i*3+2] = Math.random() * 400 - 200; // z
    }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const rainMat = new THREE.PointsMaterial({
        color: 0x00f5ff,
        size: 2,
        transparent: true,
        opacity: 0.6
    });

    rainPoints = new THREE.Points(rainGeo, rainMat);
    scene.add(rainPoints);
}

function drawRain() {
    const positions = rainPoints.geometry.attributes.position.array;
    for(let i=0; i<positions.length; i+=3) {
        positions[i+1] -= 8; // move down
        positions[i] -= 1.5; // move left
        if (positions[i+1] < 0) {
            positions[i+1] = 800;
            positions[i] = Math.random() * 800 - 400;
        }
    }
    rainPoints.geometry.attributes.position.needsUpdate = true;
}

// ── Pipes / Buildings ───────────────────────
const PIPE_W = 64;
const PIPE_D = 128; // Depth
const PIPE_GAP = 220;
const PIPE_SPEED = 1.5;
const PIPE_INTERVAL = 200;

// Each pipe has a random neon accent color
const neonColors = [0x00f5ff, 0xff00aa, 0xffdd00, 0xa855f7, 0x39ff14];

function spawnPipe() {
    const minTop = 60;
    const maxTop = canvas.height - PIPE_GAP - minTop;
    const topH   = Math.floor(Math.random() * (maxTop - minTop) + minTop);

    const color = neonColors[Math.floor(Math.random() * neonColors.length)];

    // Create a group to hold the complex building structure
    const createBuilding = (h, isTop) => {
        const group = new THREE.Group();

        // Main structural column
        const geoMain = new THREE.BoxGeometry(PIPE_W, h, PIPE_D);
        const matMain = new THREE.MeshPhongMaterial({ color: 0x080815, specular: 0x222222 });
        const meshMain = new THREE.Mesh(geoMain, matMain);

        // Add glowing neon edges
        const edgeGeo = new THREE.EdgesGeometry(geoMain);
        const edgeLines = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: color, linewidth: 2 }));
        meshMain.add(edgeLines);

        // Add tech-like details (smaller protruding boxes)
        for (let i = 0; i < 3; i++) {
            const detailH = Math.random() * 40 + 20;
            const detailGeo = new THREE.BoxGeometry(PIPE_W + 10, detailH, PIPE_D + 10);
            const detailMat = new THREE.MeshPhongMaterial({ color: 0x111122 });
            const detailMesh = new THREE.Mesh(detailGeo, detailMat);

            // Detail edges
            const dEdgeGeo = new THREE.EdgesGeometry(detailGeo);
            const dEdgeLines = new THREE.LineSegments(dEdgeGeo, new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: 0.5 }));
            detailMesh.add(dEdgeLines);

            // Position detail along the building height
            const yOffset = (Math.random() - 0.5) * (h - detailH - 20);
            detailMesh.position.y = yOffset;
            meshMain.add(detailMesh);
        }

        group.add(meshMain);
        return group;
    };

    // Top Building
    const topMesh = createBuilding(topH, true);

    // Bottom Building
    const botH = canvas.height - (topH + PIPE_GAP);
    const botMesh = createBuilding(botH, false);

    scene.add(topMesh);
    scene.add(botMesh);

    pipes.push({
        x: canvas.width + 10,
        topH,
        botY: topH + PIPE_GAP,
        passed: false,
        color: color,
        topMesh: topMesh,
        botMesh: botMesh
    });
}

function updatePipes() {
    if (frames % PIPE_INTERVAL === 0) spawnPipe();

    for (let i = pipes.length - 1; i >= 0; i--) {
        const p = pipes[i];
        p.x -= PIPE_SPEED;

        // Position meshes based on 3D coordinates.
        // Origin is roughly at top-left conceptually.
        // Top building
        p.topMesh.position.set(p.x, canvas.height/2 - p.topH/2 + 300, 0);
        // Bottom building
        const botH = canvas.height - p.botY;
        p.botMesh.position.set(p.x, canvas.height/2 - (p.botY + botH/2) + 300, 0);

        // Collision (tighter box)
        const bx = bird.x, by = bird.y, bw = 18, bh = 12;
        if (
            bx + bw > p.x - PIPE_W/2 && bx - bw < p.x + PIPE_W/2 &&
            (by - bh < p.topH || by + bh > p.botY)
        ) {
            spawnExplosion(bird.x, bird.y);
            gameOver();
        }

        // Score
        if (!p.passed && p.x + PIPE_W/2 < bird.x) {
            p.passed = true;
            score++;
            scoreValueEl.innerText = String(score).padStart(3, '0');
        }

        if (p.x + PIPE_W < -300) { // Off screen
            scene.remove(p.topMesh);
            scene.remove(p.botMesh);

            // Helper function to recursively dispose resources inside a group
            const disposeGroup = (group) => {
                group.traverse((child) => {
                    if (child.isMesh || child.isLineSegments) {
                        if (child.geometry) child.geometry.dispose();
                        if (child.material) {
                            // If material is an array, dispose all of them
                            if (Array.isArray(child.material)) {
                                child.material.forEach(mat => mat.dispose());
                            } else {
                                child.material.dispose();
                            }
                        }
                    }
                });
            };

            // Cleanup geometries/materials to prevent memory leaks
            disposeGroup(p.topMesh);
            disposeGroup(p.botMesh);

            pipes.splice(i, 1);
        }
    }
}

// ── Background draw ─────────────────────────
// Three.js Background City
const cityGroup = new THREE.Group();
scene.add(cityGroup);

const bgBuildings = [];
function initCity() {
    const buildingCount = 250;
    const neonColors = [0x00f5ff, 0xff00aa, 0xffdd00, 0xa855f7, 0x39ff14];

    for (let i = 0; i < buildingCount; i++) {
        const w = Math.random() * 80 + 40;
        const d = Math.random() * 80 + 40;
        const h = Math.random() * 800 + 200;

        const geo = new THREE.BoxGeometry(w, h, d);
        const mat = new THREE.MeshPhongMaterial({ color: 0x080815, specular: 0x111111 });
        const mesh = new THREE.Mesh(geo, mat);

        if (Math.random() > 0.4) {
            const edgeGeo = new THREE.EdgesGeometry(geo);
            const edgeColor = neonColors[Math.floor(Math.random() * neonColors.length)];
            const edgeLines = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: 0.35 }));
            mesh.add(edgeLines);
        }

        // Background buildings
        const x = Math.random() * 6000 - 1500;
        const z = - (Math.random() * 1500 + 300);
        const y = h / 2 - 100;

        mesh.position.set(x, y, z);
        cityGroup.add(mesh);

        // further buildings move slower
        const depthFactor = 300 / Math.abs(z);
        bgBuildings.push({ mesh, speed: 1.5 * depthFactor });
    }

    // Add Fog to blend into darkness
    scene.fog = new THREE.FogExp2(0x050510, 0.0008);
}

function drawBackground() {
    for (let i = 0; i < bgBuildings.length; i++) {
        const b = bgBuildings[i];
        b.mesh.position.x -= b.speed;
        if (b.mesh.position.x < -2000) {
            b.mesh.position.x = 4000;
        }
    }
}

// ── Ground strip ────────────────────────────
const groundGeo = new THREE.PlaneGeometry(3000, 3000);
const groundMat = new THREE.MeshPhongMaterial({ color: 0x050510, specular: 0x222222 });
const groundMesh = new THREE.Mesh(groundGeo, groundMat);
groundMesh.rotation.x = -Math.PI / 2; // Flat on the floor
groundMesh.position.set(0, -100, 0); // Ground lowered
scene.add(groundMesh);

// Ground Grid for neon effect
const groundGrid = new THREE.GridHelper(3000, 100, 0x00f5ff, 0x00f5ff);
groundGrid.position.set(0, -99, 0);
groundGrid.material.opacity = 0.4;
groundGrid.material.transparent = true;
scene.add(groundGrid);

function drawGround() {
    groundGrid.position.x -= 1.5;
    if (groundGrid.position.x < -30) groundGrid.position.x = 0; // 3000/100 = 30
}

// ── Main Loop ───────────────────────────────
function loop() {
    drawBackground();
    drawRain();

    if (state === STATE.PLAYING || state === STATE.GAMEOVER) {
        updatePipes();
    } else if (state === STATE.START) {
        // Idle drone bob
        bird.y = 300 + Math.sin(Date.now() * 0.003) * 12;
    }

    drawGround();
    bird.update();
    bird.draw();
    updateParticles();

    if (state === STATE.PLAYING) frames++;

    camera.lookAt(droneGroup.position.x + 300, 300, 0);
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
}

// ── Controls ────────────────────────────────
function handleInput() {
    if (state === STATE.START)    startGame();
    else if (state === STATE.PLAYING) bird.flap();
}

window.addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); handleInput(); } });
canvas.addEventListener('mousedown', handleInput);
canvas.addEventListener('touchstart', e => { e.preventDefault(); handleInput(); }, { passive: false });

// ── State Functions ──────────────────────────
function startGame() {
    state = STATE.PLAYING;
    startScreen.classList.add('hidden');
    scoreValueEl.innerText = '000';
    bird.reset();
    bird.flap();
    frames = 0;
}

function gameOver() {
    if (state === STATE.GAMEOVER) return;
    state = STATE.GAMEOVER;
    if (score > best) { best = score; localStorage.setItem('cyberFlapBest', best); }
    finalScoreEl.innerText = String(score).padStart(3, '0');
    bestScoreEl.innerText  = String(best).padStart(3, '0');
    setTimeout(() => gameOverScreen.classList.remove('hidden'), 600);
}

function resetGame() {
    // Helper function to recursively dispose resources inside a group
    const disposeGroup = (group) => {
        group.traverse((child) => {
            if (child.isMesh || child.isLineSegments) {
                if (child.geometry) child.geometry.dispose();
                if (child.material) {
                    if (Array.isArray(child.material)) {
                        child.material.forEach(mat => mat.dispose());
                    } else {
                        child.material.dispose();
                    }
                }
            }
        });
    };

    // Clear 3D meshes
    pipes.forEach(p => {
        scene.remove(p.topMesh);
        scene.remove(p.botMesh);
        disposeGroup(p.topMesh);
        disposeGroup(p.botMesh);
    });
    particles.forEach(p => {
        scene.remove(p.mesh);
        p.mesh.material.dispose();
    });

    pipes = [];
    particles = [];
    score = 0;
    frames = 0;
    state = STATE.START;
    scoreValueEl.innerText = '000';
    gameOverScreen.classList.add('hidden');
    startScreen.classList.remove('hidden');
    bird.reset();
}

// ── Init ─────────────────────────────────────
initRain();
initCity();
loop();
