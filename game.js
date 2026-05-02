// ─────────────────────────────────────────
//  CYBER FLAP — Game Engine
// ─────────────────────────────────────────
const canvas = document.getElementById('gameCanvas');
const ctx    = canvas.getContext('2d');
canvas.width  = 400;
canvas.height = 600;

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
const bird = {
    x: 90, y: 300,
    vy: 0,
    gravity: 0.12,
    jump: -3.8,
    w: 48, h: 32,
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
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.rotation);

        // Thruster glow underneath
        if (this.thrusterGlow > 0) {
            const g = ctx.createRadialGradient(0, 10, 0, 0, 10, 30);
            g.addColorStop(0, `rgba(0,245,255,${this.thrusterGlow * 0.8})`);
            g.addColorStop(1, 'rgba(0,245,255,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.ellipse(0, 10, 30, 20, 0, 0, Math.PI * 2);
            ctx.fill();
        }

        // Draw drone image or fallback shape
        if (assetsReady && assets.drone.naturalWidth > 0) {
            ctx.drawImage(assets.drone, -this.w/2, -this.h/2, this.w, this.h);
        } else {
            // Fallback — neon drone shape
            ctx.fillStyle = '#111';
            ctx.strokeStyle = '#00f5ff';
            ctx.lineWidth = 2;
            ctx.shadowBlur = 12;
            ctx.shadowColor = '#00f5ff';
            ctx.fillRect(-18, -8, 36, 16);
            ctx.strokeRect(-18, -8, 36, 16);
            // Propeller glows
            [[-22, -12],[22, -12],[-22, 12],[22, 12]].forEach(([px, py]) => {
                ctx.fillStyle = '#ff00aa';
                ctx.shadowColor = '#ff00aa';
                ctx.beginPath();
                ctx.arc(px, py, 6, 0, Math.PI * 2);
                ctx.fill();
            });
        }

        ctx.restore();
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
function spawnThrusterParticles() {
    for (let i = 0; i < 8; i++) {
        particles.push({
            x: bird.x + (Math.random() - 0.5) * 20,
            y: bird.y + 12,
            vx: (Math.random() - 0.5) * 1.5,
            vy: Math.random() * 2 + 1,
            life: 1,
            color: Math.random() > 0.5 ? '#00f5ff' : '#ff00aa'
        });
    }
}
function spawnExplosion(x, y) {
    for (let i = 0; i < 30; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = Math.random() * 4 + 1;
        particles.push({
            x, y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 1,
            color: ['#ff00aa','#00f5ff','#ffdd00','#ffffff'][Math.floor(Math.random()*4)]
        });
    }
}
function updateParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx; p.y += p.vy; p.life -= 0.035;
        if (p.life <= 0) { particles.splice(i, 1); continue; }
        ctx.save();
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.shadowBlur = 8;
        ctx.shadowColor = p.color;
        const sz = 3 * p.life;
        ctx.fillRect(p.x - sz/2, p.y - sz/2, sz, sz);
        ctx.restore();
    }
}

// ── Rain ────────────────────────────────────
function initRain() {
    rainDrops = [];
    for (let i = 0; i < 80; i++) {
        rainDrops.push({
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height,
            len: Math.random() * 15 + 8,
            speed: Math.random() * 5 + 6,
            alpha: Math.random() * 0.3 + 0.1
        });
    }
}
function drawRain() {
    ctx.save();
    ctx.strokeStyle = '#00f5ff';
    ctx.lineWidth = 0.5;
    rainDrops.forEach(d => {
        ctx.globalAlpha = d.alpha;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - 2, d.y + d.len);
        ctx.stroke();
        d.y += d.speed;
        d.x -= 1;
        if (d.y > canvas.height) { d.y = -d.len; d.x = Math.random() * canvas.width; }
    });
    ctx.restore();
}

// ── Pipes / Buildings ───────────────────────
const PIPE_W = 64;
const PIPE_GAP = 220;
const PIPE_SPEED = 1.5;
const PIPE_INTERVAL = 200;

// Each pipe has a random neon accent color
const neonColors = ['#00f5ff', '#ff00aa', '#ffdd00', '#a855f7', '#39ff14'];

function spawnPipe() {
    const minTop = 60;
    const maxTop = canvas.height - PIPE_GAP - minTop;
    const topH   = Math.floor(Math.random() * (maxTop - minTop) + minTop);
    pipes.push({
        x: canvas.width + 10,
        topH,
        botY: topH + PIPE_GAP,
        passed: false,
        color: neonColors[Math.floor(Math.random() * neonColors.length)]
    });
}

function drawBuilding(x, y, w, h, color, flipped) {
    ctx.save();

    if (assetsReady && assets.building.naturalWidth > 0) {
        // Draw textured building
        ctx.drawImage(assets.building, x, y, w, h);
        // Neon edge overlay
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.shadowBlur = 12;
        ctx.shadowColor = color;
        ctx.strokeRect(x, y, w, h);
    } else {
        // Fallback
        ctx.fillStyle = '#0a0a1a';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.shadowBlur = 15;
        ctx.shadowColor = color;
        ctx.strokeRect(x, y, w, h);
        // Fake windows
        ctx.shadowBlur = 0;
        for (let wy = y + 8; wy < y + h - 10; wy += 14) {
            for (let wx = x + 6; wx < x + w - 10; wx += 12) {
                if (Math.random() > 0.3) {
                    ctx.fillStyle = `rgba(${Math.random()>0.5?'255,220,50':'0,245,255'},${Math.random()*0.6+0.2})`;
                    ctx.fillRect(wx, wy, 7, 5);
                }
            }
        }
    }

    // Cap / lip
    const capH = 12;
    const capX = x - 6;
    const capW = w + 12;
    const capY = flipped ? y : y + h - capH;
    ctx.fillStyle = color;
    ctx.shadowBlur = 20;
    ctx.shadowColor = color;
    ctx.fillRect(capX, capY, capW, capH);

    ctx.restore();
}

function updatePipes() {
    if (frames % PIPE_INTERVAL === 0) spawnPipe();

    for (let i = pipes.length - 1; i >= 0; i--) {
        const p = pipes[i];
        p.x -= PIPE_SPEED;

        // Draw top building
        drawBuilding(p.x, 0, PIPE_W, p.topH, p.color, false);
        // Draw bottom building
        drawBuilding(p.x, p.botY, PIPE_W, canvas.height - p.botY, p.color, true);

        // Collision (tighter box)
        const bx = bird.x, by = bird.y, bw = 18, bh = 12;
        if (
            bx + bw > p.x && bx - bw < p.x + PIPE_W &&
            (by - bh < p.topH || by + bh > p.botY)
        ) {
            spawnExplosion(bird.x, bird.y);
            gameOver();
        }

        // Score
        if (!p.passed && p.x + PIPE_W < bird.x) {
            p.passed = true;
            score++;
            scoreValueEl.innerText = String(score).padStart(3, '0');
        }

        if (p.x + PIPE_W < 0) pipes.splice(i, 1);
    }
}

// ── Background draw ─────────────────────────
let bgFarX = 0, bgNearX = 0;

function drawBackground() {
    if (assetsReady && assets.bgFar.naturalWidth > 0) {
        // Far layer
        const farW = canvas.width * 1.5;
        bgFarX -= 0.3;
        if (bgFarX <= -farW) bgFarX = 0;
        ctx.drawImage(assets.bgFar, bgFarX, 0, farW, canvas.height);
        ctx.drawImage(assets.bgFar, bgFarX + farW, 0, farW, canvas.height);

        // Near layer
        bgNearX -= 0.7;
        if (bgNearX <= -canvas.width) bgNearX = 0;
        ctx.drawImage(assets.bgNear, bgNearX, 80, canvas.width, canvas.height - 80);
        ctx.drawImage(assets.bgNear, bgNearX + canvas.width, 80, canvas.width, canvas.height - 80);
    } else {
        // Fallback gradient background
        const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
        grad.addColorStop(0, '#050510');
        grad.addColorStop(0.6, '#0a0520');
        grad.addColorStop(1, '#050510');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Neon horizon glow
        const hGrad = ctx.createLinearGradient(0, 250, 0, 350);
        hGrad.addColorStop(0, 'transparent');
        hGrad.addColorStop(0.5, 'rgba(255,0,170,0.06)');
        hGrad.addColorStop(1, 'transparent');
        ctx.fillStyle = hGrad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
}

// ── Ground strip ────────────────────────────
function drawGround() {
    ctx.save();
    ctx.fillStyle = '#05050f';
    ctx.fillRect(0, canvas.height - 30, canvas.width, 30);
    ctx.strokeStyle = '#00f5ff';
    ctx.lineWidth = 1;
    ctx.shadowBlur = 10;
    ctx.shadowColor = '#00f5ff';
    ctx.beginPath();
    ctx.moveTo(0, canvas.height - 30);
    ctx.lineTo(canvas.width, canvas.height - 30);
    ctx.stroke();
    ctx.restore();
}

// ── Scan-line overlay ───────────────────────
function drawScanlines() {
    ctx.save();
    ctx.globalAlpha = 0.04;
    ctx.fillStyle = '#000';
    for (let y = 0; y < canvas.height; y += 3) {
        ctx.fillRect(0, y, canvas.width, 1);
    }
    ctx.restore();
}

// ── Glitch effect ───────────────────────────
function maybeGlitch() {
    glitchTimer--;
    if (glitchTimer > 0) {
        ctx.save();
        ctx.globalAlpha = 0.15;
        const sliceY = Math.random() * canvas.height;
        const sliceH = Math.random() * 8 + 2;
        const offset = (Math.random() - 0.5) * 20;
        ctx.drawImage(canvas, 0, sliceY, canvas.width, sliceH, offset, sliceY, canvas.width, sliceH);
        ctx.restore();
    }
    if (Math.random() < 0.005) glitchTimer = Math.floor(Math.random() * 8 + 3);
}

// ── Main Loop ───────────────────────────────
function loop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    drawBackground();
    drawRain();

    if (state === STATE.PLAYING || state === STATE.GAMEOVER) {
        updatePipes();
    } else if (state === STATE.START) {
        // Idle drone bob
        bird.y = 300 + Math.sin(Date.now() * 0.003) * 12;
        bgFarX  -= 0.3;
        bgNearX -= 0.7;
    }

    drawGround();
    bird.update();
    bird.draw();
    updateParticles();
    drawScanlines();
    maybeGlitch();

    if (state === STATE.PLAYING) frames++;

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
loop();
