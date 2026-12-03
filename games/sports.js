window.initSportsGame = () => {
    const canvas = document.getElementById('sportsCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const utils = window.gameUtils;

    const W = canvas.width;
    const H = canvas.height;
    const WIN_SCORE = 7;

    // Table geometry inside stadium floor
    const TBL = { x: 46, y: 34, w: W - 92, h: H - 68 };

    // Pre-bake subtle matte table grain pattern
    const texCanvas = document.createElement('canvas');
    texCanvas.width = 64; texCanvas.height = 64;
    const tctx = texCanvas.getContext('2d');
    tctx.fillStyle = '#0c2742';
    tctx.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 180; i++) {
        tctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.04)';
        tctx.fillRect(Math.random() * 64, Math.random() * 64, 2, 1);
    }
    const tablePattern = ctx.createPattern(texCanvas, 'repeat');

    const MODES = [
        { id: 'easy', label: '1: AMATEUR AI', aiSpeed: 3.7, aiError: 26, aiReact: 0.48 },
        { id: 'pro', label: '2: PRO AI', aiSpeed: 5.7, aiError: 11, aiReact: 0.75 },
        { id: 'cyber', label: '3: CHAMPION AI', aiSpeed: 7.5, aiError: 3, aiReact: 0.94 },
        { id: '2p', label: '4: 2P LOCAL', aiSpeed: 0, aiError: 0, aiReact: 0 }
    ];

    let modeIndex = 1;
    let state = 'menu';
    let serveTimer = 0;
    let shake = 0;
    let rally = 0;
    let maxRally = 0;
    let arcadeScore = 0;
    let newRecord = false;
    let winner = null;
    let lastHitter = 'p1';
    let powerupSpawnTimer = 420;
    let frameCount = 0;

    const p1 = { x: TBL.x + 18, y: H / 2 - 42, prevY: H / 2 - 42, vy: 0, w: 14, h: 84, baseH: 84, score: 0, speed: 7.4, flash: 0, expandTimer: 0, shrinkTimer: 0 };
    const p2 = { x: TBL.x + TBL.w - 32, y: H / 2 - 42, prevY: H / 2 - 42, vy: 0, w: 14, h: 84, baseH: 84, score: 0, speed: 7.4, flash: 0, expandTimer: 0, shrinkTimer: 0, targetOffset: 0 };

    let balls = [];
    let particles = [];
    let powerups = [];
    let floatingTexts = [];
    const keys = {};

    function createBall(dir = (Math.random() > 0.5 ? 1 : -1), isBonus = false) {
        const angle = (Math.random() * 0.65 - 0.325);
        const speed = isBonus ? 6.2 : 6.1;
        return {
            x: W / 2,
            y: H / 2 + (isBonus ? (Math.random() * 60 - 30) : 0),
            r: isBonus ? 8 : 9,
            dx: dir * speed * Math.cos(angle),
            dy: speed * Math.sin(angle),
            spin: 0,
            heightPhase: 0,
            speed,
            fire: false,
            fireTimer: 0,
            isBonus,
            trail: []
        };
    }

    function spawnParticles(x, y, color, count = 12, speedScale = 1) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = (1.2 + Math.random() * 4.0) * speedScale;
            particles.push({
                x, y,
                vx: Math.cos(a) * s,
                vy: Math.sin(a) * s,
                life: 1,
                decay: 0.03 + Math.random() * 0.03,
                size: 1.5 + Math.random() * 2.5,
                color
            });
        }
    }

    function addText(x, y, text, color = '#fff') {
        floatingTexts.push({ x, y, text, color, life: 1 });
    }

    function startMatch() {
        p1.score = 0; p2.score = 0;
        p1.h = p1.baseH; p2.h = p2.baseH;
        p1.y = H / 2 - p1.h / 2; p2.y = H / 2 - p2.h / 2;
        p1.prevY = p1.y; p2.prevY = p2.y;
        p1.expandTimer = p1.shrinkTimer = 0;
        p2.expandTimer = p2.shrinkTimer = 0;
        rally = 0; maxRally = 0; arcadeScore = 0;
        newRecord = false; winner = null;
        powerups = []; powerupSpawnTimer = 360;
        balls = [createBall(Math.random() > 0.5 ? 1 : -1, false)];
        serveTimer = 40;
        state = 'playing';
        utils.sfx.play('score');
    }

    function resetServe(dir) {
        rally = 0;
        balls = [createBall(dir, false)];
        serveTimer = 38;
    }

    function spawnPowerup() {
        const types = [
            { type: 'EXPAND', color: '#38bdf8', label: '+WIDE' },
            { type: 'FIRE', color: '#f97316', label: 'SMASH' },
            { type: 'MULTI', color: '#c084fc', label: '2x BALL' },
            { type: 'SHRINK', color: '#fb7185', label: '-FOE' }
        ];
        const pick = types[Math.floor(Math.random() * types.length)];
        powerups.push({
            x: W * 0.34 + Math.random() * (W * 0.32),
            y: TBL.y + 38 + Math.random() * (TBL.h - 76),
            r: 15,
            pulse: 0,
            ...pick
        });
    }

    function applyPowerup(pu, ball) {
        const hitter = lastHitter === 'p1' ? p1 : p2;
        const foe = lastHitter === 'p1' ? p2 : p1;
        utils.sfx.play('powerup');
        spawnParticles(pu.x, pu.y, pu.color, 18, 1.2);

        if (pu.type === 'EXPAND') {
            hitter.expandTimer = 420; hitter.shrinkTimer = 0;
            addText(pu.x, pu.y, 'OVERSIZE RACKET!', pu.color);
        } else if (pu.type === 'SHRINK') {
            foe.shrinkTimer = 360; foe.expandTimer = 0;
            addText(pu.x, pu.y, 'FOE SHRUNK!', pu.color);
        } else if (pu.type === 'FIRE') {
            ball.fire = true; ball.fireTimer = 300;
            ball.dx *= 1.16; ball.dy *= 1.16;
            addText(pu.x, pu.y, 'POWER SMASH!', pu.color);
        } else if (pu.type === 'MULTI') {
            if (balls.length < 3) balls.push(createBall(ball.dx >= 0 ? 1 : -1, true));
            addText(pu.x, pu.y, 'MULTI-BALL!', pu.color);
        }
        arcadeScore += 35;
    }

    function getModeRects() {
        const bw = 158, bh = 36, gap = 12;
        const total = MODES.length * bw + (MODES.length - 1) * gap;
        const startX = (W - total) / 2;
        const y = 215;
        return MODES.map((m, i) => ({ x: startX + i * (bw + gap), y, w: bw, h: bh, idx: i }));
    }

    const onKeyDown = (e) => {
        keys[e.key] = true; keys[e.code] = true;
        if (state === 'menu') {
            if (['1', '2', '3', '4'].includes(e.key)) {
                modeIndex = parseInt(e.key, 10) - 1;
                utils.sfx.play('hit');
            } else if (e.code === 'Space' || e.key === 'Enter') {
                startMatch();
            }
        } else if (state === 'gameover') {
            if (e.code === 'Space' || e.key === 'r' || e.key === 'R' || e.key === 'Enter') {
                startMatch();
            }
        }
    };
    const onKeyUp = (e) => { keys[e.key] = false; keys[e.code] = false; };

    const onMouseMove = (e) => {
        if (state !== 'playing' || utils.paused || MODES[modeIndex].id === '2p') return;
        const rect = canvas.getBoundingClientRect();
        const mouseY = (e.clientY - rect.top) * (H / rect.height);
        p1.y = Math.max(TBL.y + 4, Math.min(TBL.y + TBL.h - p1.h - 4, mouseY - p1.h / 2));
    };

    const onCanvasClick = (e) => {
        const rect = canvas.getBoundingClientRect();
        const mx = (e.clientX - rect.left) * (W / rect.width);
        const my = (e.clientY - rect.top) * (H / rect.height);
        if (state === 'menu') {
            for (const r of getModeRects()) {
                if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) {
                    modeIndex = r.idx;
                    utils.sfx.play('hit');
                    return;
                }
            }
            startMatch();
        } else if (state === 'gameover') {
            startMatch();
        }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('click', onCanvasClick);

    utils.registerCleanup(() => {
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('keyup', onKeyUp);
        canvas.removeEventListener('mousemove', onMouseMove);
        canvas.removeEventListener('click', onCanvasClick);
    });

    function updatePaddleSize(p) {
        if (p.expandTimer > 0) { p.expandTimer--; p.h = p.baseH * 1.42; }
        else if (p.shrinkTimer > 0) { p.shrinkTimer--; p.h = p.baseH * 0.65; }
        else { p.h = p.baseH; }
        p.y = Math.max(TBL.y + 4, Math.min(TBL.y + TBL.h - p.h - 4, p.y));
        if (p.flash > 0) p.flash--;
    }

    function update() {
        frameCount++;
        if (utils.paused || state !== 'playing') return;

        if (shake > 0) shake *= 0.84;
        if (shake < 0.2) shake = 0;

        p1.prevY = p1.y;
        p2.prevY = p2.y;
        updatePaddleSize(p1);
        updatePaddleSize(p2);

        const is2P = MODES[modeIndex].id === '2p';
        const p1Up = keys['w'] || keys['W'] || (!is2P && keys['ArrowUp']);
        const p1Down = keys['s'] || keys['S'] || (!is2P && keys['ArrowDown']);
        if (p1Up) p1.y -= p1.speed;
        if (p1Down) p1.y += p1.speed;
        p1.y = Math.max(TBL.y + 4, Math.min(TBL.y + TBL.h - p1.h - 4, p1.y));
        p1.vy = p1.y - p1.prevY;

        if (is2P) {
            if (keys['ArrowUp']) p2.y -= p2.speed;
            if (keys['ArrowDown']) p2.y += p2.speed;
        } else if (balls.length > 0) {
            const mode = MODES[modeIndex];
            let targetBall = balls[0];
            for (const b of balls) {
                if (b.dx > 0 && (targetBall.dx <= 0 || b.x > targetBall.x)) targetBall = b;
            }
            const center = p2.y + p2.h / 2;
            const aimY = targetBall.dx > 0 ? targetBall.y + p2.targetOffset : H / 2;
            const diff = aimY - center;
            if (Math.abs(diff) > 5) {
                p2.y += Math.sign(diff) * Math.min(mode.aiSpeed, Math.abs(diff) * mode.aiReact);
            }
        }
        p2.y = Math.max(TBL.y + 4, Math.min(TBL.y + TBL.h - p2.h - 4, p2.y));
        p2.vy = p2.y - p2.prevY;

        for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.x += pt.vx; pt.y += pt.vy; pt.life -= pt.decay;
            if (pt.life <= 0) particles.splice(i, 1);
        }
        for (let i = floatingTexts.length - 1; i >= 0; i--) {
            const ft = floatingTexts[i];
            ft.y -= 0.7; ft.life -= 0.02;
            if (ft.life <= 0) floatingTexts.splice(i, 1);
        }

        if (serveTimer > 0) { serveTimer--; return; }

        powerupSpawnTimer--;
        if (powerupSpawnTimer <= 0 && powerups.length < 2) {
            spawnPowerup();
            powerupSpawnTimer = 460 + Math.floor(Math.random() * 180);
        }
        powerups.forEach(pu => pu.pulse += 0.08);

        for (let bi = balls.length - 1; bi >= 0; bi--) {
            const b = balls[bi];
            if (b.fireTimer > 0) { b.fireTimer--; if (b.fireTimer === 0) b.fire = false; }

            b.trail.push({ x: b.x, y: b.y });
            if (b.trail.length > 9) b.trail.shift();

            // Subtle Magnus spin curve
            b.dy += b.spin * 0.045;
            b.spin *= 0.992;
            b.heightPhase += 0.14;

            b.x += b.dx;
            b.y += b.dy;

            // Table side edge bounce
            if (b.y - b.r < TBL.y + 3) {
                b.y = TBL.y + 3 + b.r;
                b.dy = Math.abs(b.dy);
                utils.sfx.play('wall');
                spawnParticles(b.x, b.y, '#e2e8f0', 6, 0.7);
            } else if (b.y + b.r > TBL.y + TBL.h - 3) {
                b.y = TBL.y + TBL.h - 3 - b.r;
                b.dy = -Math.abs(b.dy);
                utils.sfx.play('wall');
                spawnParticles(b.x, b.y, '#e2e8f0', 6, 0.7);
            }

            // Powerups
            for (let pi = powerups.length - 1; pi >= 0; pi--) {
                const pu = powerups[pi];
                if (Math.hypot(b.x - pu.x, b.y - pu.y) < b.r + pu.r) {
                    applyPowerup(pu, b);
                    powerups.splice(pi, 1);
                }
            }

            // P1 Paddle hit
            if (b.dx < 0 && b.x - b.r <= p1.x + p1.w && b.x + b.r >= p1.x &&
                b.y + b.r >= p1.y && b.y - b.r <= p1.y + p1.h) {
                b.x = p1.x + p1.w + b.r;
                const hitPoint = Math.max(-1, Math.min(1, (b.y - (p1.y + p1.h / 2)) / (p1.h / 2)));
                const angle = hitPoint * (Math.PI / 3.5);
                const curSpeed = Math.min(13.5, Math.hypot(b.dx, b.dy) * 1.05 + Math.min(1.2, Math.abs(p1.vy) * 0.08));
                b.dx = Math.cos(angle) * curSpeed;
                b.dy = Math.sin(angle) * curSpeed;
                b.spin = Math.max(-1.6, Math.min(1.6, p1.vy * 0.16));
                p1.flash = 8;
                lastHitter = 'p1';
                rally++;
                if (rally > maxRally) maxRally = rally;
                arcadeScore += 10 + Math.min(40, rally * 2);
                shake = Math.min(6, curSpeed * 0.35);
                p2.targetOffset = (Math.random() * 2 - 1) * MODES[modeIndex].aiError;
                utils.sfx.play('hit');
                spawnParticles(b.x, b.y, '#38bdf8', 12);
                if (Math.abs(b.spin) > 0.7) addText(b.x + 20, b.y - 12, 'TOPSPIN!', '#7dd3fc');
            }

            // P2 Paddle hit
            if (b.dx > 0 && b.x + b.r >= p2.x && b.x - b.r <= p2.x + p2.w &&
                b.y + b.r >= p2.y && b.y - b.r <= p2.y + p2.h) {
                b.x = p2.x - b.r;
                const hitPoint = Math.max(-1, Math.min(1, (b.y - (p2.y + p2.h / 2)) / (p2.h / 2)));
                const angle = hitPoint * (Math.PI / 3.5);
                const curSpeed = Math.min(13.5, Math.hypot(b.dx, b.dy) * 1.05 + Math.min(1.2, Math.abs(p2.vy) * 0.08));
                b.dx = -Math.cos(angle) * curSpeed;
                b.dy = Math.sin(angle) * curSpeed;
                b.spin = Math.max(-1.6, Math.min(1.6, p2.vy * 0.16));
                p2.flash = 8;
                lastHitter = 'p2';
                rally++;
                if (rally > maxRally) maxRally = rally;
                shake = Math.min(6, curSpeed * 0.35);
                utils.sfx.play('hit');
                spawnParticles(b.x, b.y, '#fb7185', 12);
            }

            // Goals
            if (b.x + b.r < TBL.x - 10) {
                p2.score++; shake = 9;
                spawnParticles(TBL.x, b.y, '#fb7185', 20, 1.4);
                utils.sfx.play('losePoint');
                if (b.isBonus && balls.length > 1) balls.splice(bi, 1);
                else {
                    if (p2.score >= WIN_SCORE) { endMatch('p2'); return; }
                    resetServe(1); return;
                }
            } else if (b.x - b.r > TBL.x + TBL.w + 10) {
                p1.score++; arcadeScore += 100; shake = 9;
                spawnParticles(TBL.x + TBL.w, b.y, '#38bdf8', 20, 1.4);
                utils.sfx.play('score');
                if (b.isBonus && balls.length > 1) balls.splice(bi, 1);
                else {
                    if (p1.score >= WIN_SCORE) { endMatch('p1'); return; }
                    resetServe(-1); return;
                }
            }
        }
    }

    function endMatch(winSide) {
        winner = winSide;
        if (winSide === 'p1') {
            arcadeScore += 300 + (p1.score - p2.score) * 40;
            utils.sfx.play('win');
        } else {
            utils.sfx.play('gameover');
        }
        newRecord = utils.highScore.set('sports', arcadeScore);
        state = 'gameover';
    }

    function drawTable() {
        // Dark stadium hardwood / rubberized floor
        const floorGrad = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, W * 0.7);
        floorGrad.addColorStop(0, '#162032');
        floorGrad.addColorStop(1, '#050811');
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, 0, W, H);

        // Table drop shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
        ctx.beginPath();
        ctx.roundRect(TBL.x + 6, TBL.y + 10, TBL.w, TBL.h, 8);
        ctx.fill();

        // Table frame edge (bevel)
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.roundRect(TBL.x - 3, TBL.y - 3, TBL.w + 6, TBL.h + 6, 8);
        ctx.fill();

        // Matte tournament surface with texture
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(TBL.x, TBL.y, TBL.w, TBL.h, 5);
        ctx.clip();
        ctx.fillStyle = tablePattern || '#0c2742';
        ctx.fillRect(TBL.x, TBL.y, TBL.w, TBL.h);

        // Overhead arena spotlight sheen
        const sheen = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, TBL.w * 0.6);
        sheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
        sheen.addColorStop(1, 'rgba(0, 0, 0, 0.25)');
        ctx.fillStyle = sheen;
        ctx.fillRect(TBL.x, TBL.y, TBL.w, TBL.h);

        // Regulation white lines
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.82)';
        ctx.lineWidth = 3;
        ctx.strokeRect(TBL.x + 2, TBL.y + 2, TBL.w - 4, TBL.h - 4);

        // Doubles center line
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
        ctx.beginPath();
        ctx.moveTo(TBL.x + 2, H / 2);
        ctx.lineTo(TBL.x + TBL.w - 2, H / 2);
        ctx.stroke();
        ctx.restore();

        // Center 3D Net Shadow & Mesh
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.fillRect(W / 2 + 2, TBL.y, 7, TBL.h);

        ctx.fillStyle = 'rgba(226, 232, 240, 0.25)';
        ctx.fillRect(W / 2 - 2, TBL.y - 6, 4, TBL.h + 12);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(W / 2, TBL.y - 6);
        ctx.lineTo(W / 2, TBL.y + TBL.h + 6);
        ctx.stroke();
        ctx.setLineDash([]);

        // Net metal clamps/posts
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(W / 2 - 5, TBL.y - 10, 10, 8);
        ctx.fillRect(W / 2 - 5, TBL.y + TBL.h + 2, 10, 8);
    }

    function drawRacket(p, rubberColor, trimColor) {
        const cx = p.x + p.w / 2;
        const cy = p.y + p.h / 2;

        // Table drop shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.beginPath();
        ctx.roundRect(p.x + 5, p.y + 6, p.w, p.h, 7);
        ctx.fill();

        // Wood/Carbon Handle protruding outward
        const handleX = p === p1 ? p.x - 10 : p.x + p.w;
        ctx.fillStyle = '#92400e';
        ctx.fillRect(handleX, cy - 6, 10, 12);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(handleX + 2, cy - 4, 6, 8);

        // Paddle Blade with 3D metallic edge & rubber face
        const grad = ctx.createLinearGradient(p.x, p.y, p.x + p.w, p.y);
        grad.addColorStop(0, p.flash > 0 ? '#ffffff' : trimColor);
        grad.addColorStop(0.5, p.flash > 0 ? '#ffffff' : rubberColor);
        grad.addColorStop(1, '#0f172a');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(p.x, p.y, p.w, p.h, 7);
        ctx.fill();

        // Specular edge highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.lineWidth = 1;
        ctx.stroke();
    }

    function drawRealisticBall(b) {
        const arcHeight = 4 + Math.abs(Math.sin(b.heightPhase)) * 6;
        // Ground drop shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.beginPath();
        ctx.ellipse(b.x + arcHeight * 0.7, b.y + arcHeight * 0.9, b.r * 0.9, b.r * 0.75, 0, 0, Math.PI * 2);
        ctx.fill();

        // Motion trail
        for (let i = 0; i < b.trail.length; i++) {
            const t = b.trail[i];
            const alpha = ((i + 1) / b.trail.length) * (b.fire ? 0.42 : 0.2);
            ctx.fillStyle = b.fire ? `rgba(249, 115, 22, ${alpha})` : `rgba(255, 255, 255, ${alpha})`;
            ctx.beginPath();
            ctx.arc(t.x, t.y, b.r * ((i + 1) / b.trail.length) * 0.85, 0, Math.PI * 2);
            ctx.fill();
        }

        // 3D Shaded Sphere
        const grad = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.15, b.x, b.y, b.r);
        if (b.fire) {
            grad.addColorStop(0, '#fff7ed');
            grad.addColorStop(0.5, '#fb923c');
            grad.addColorStop(1, '#c2410c');
        } else if (b.isBonus) {
            grad.addColorStop(0, '#faf5ff');
            grad.addColorStop(0.5, '#c084fc');
            grad.addColorStop(1, '#6b21a8');
        } else {
            grad.addColorStop(0, '#ffffff');
            grad.addColorStop(0.65, '#f1f5f9');
            grad.addColorStop(1, '#94a3b8');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
    }

    function draw() {
        ctx.save();
        if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

        drawTable();

        // Powerups
        for (const pu of powerups) {
            const scale = 1 + Math.sin(pu.pulse) * 0.1;
            ctx.save();
            ctx.translate(pu.x, pu.y);
            ctx.scale(scale, scale);
            ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
            ctx.strokeStyle = pu.color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, pu.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.font = 'bold 9px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(pu.label, 0, 0);
            ctx.restore();
        }

        drawRacket(p1, '#0284c7', '#38bdf8');
        drawRacket(p2, '#be123c', '#fb7185');

        for (const b of balls) drawRealisticBall(b);

        for (const pt of particles) {
            ctx.globalAlpha = Math.max(0, pt.life);
            ctx.fillStyle = pt.color;
            ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
        }
        ctx.globalAlpha = 1;

        for (const ft of floatingTexts) {
            ctx.globalAlpha = Math.max(0, ft.life);
            ctx.fillStyle = ft.color;
            ctx.font = 'bold 13px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(ft.text, ft.x, ft.y);
        }
        ctx.globalAlpha = 1;

        // Stadium Scoreboard HUD
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.beginPath(); ctx.roundRect(W / 2 - 110, 4, 220, 26, 6); ctx.fill();
        ctx.font = '900 18px Outfit, sans-serif';
        ctx.fillStyle = '#38bdf8';
        ctx.fillText(p1.score, W / 2 - 48, 23);
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 12px Inter, sans-serif';
        ctx.fillText('VS', W / 2, 21);
        ctx.font = '900 18px Outfit, sans-serif';
        ctx.fillStyle = '#fb7185';
        ctx.fillText(p2.score, W / 2 + 48, 23);

        ctx.font = '600 12px Inter, sans-serif';
        ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
        ctx.fillText(`RALLY: ${rally}  |  SCORE: ${arcadeScore}  |  BEST: ${utils.highScore.get('sports')}`, W / 2, H - 11);

        if (serveTimer > 0 && state === 'playing') {
            ctx.fillStyle = 'rgba(255,255,255,0.9)';
            ctx.font = 'bold 16px Inter, sans-serif';
            ctx.fillText('SERVE...', W / 2, H / 2 - 26);
        }

        if (state === 'menu') {
            ctx.fillStyle = 'rgba(5, 8, 17, 0.84)';
            ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#38bdf8';
            ctx.font = '900 36px Outfit, sans-serif';
            ctx.fillText('TOURNAMENT PING PONG', W / 2, 115);
            ctx.fillStyle = '#cbd5e1';
            ctx.font = '15px Inter, sans-serif';
            ctx.fillText('Realistic spin physics, carbon rackets & stadium arena. First to 7 wins.', W / 2, 152);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '13px Inter, sans-serif';
            ctx.fillText('Select Mode (Click or Press 1-4):', W / 2, 195);

            for (const r of getModeRects()) {
                const selected = r.idx === modeIndex;
                ctx.fillStyle = selected ? '#38bdf8' : 'rgba(255,255,255,0.08)';
                ctx.strokeStyle = selected ? '#38bdf8' : 'rgba(255,255,255,0.25)';
                ctx.lineWidth = 2;
                ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 8); ctx.fill(); ctx.stroke();
                ctx.fillStyle = selected ? '#050811' : '#f8fafc';
                ctx.font = 'bold 12px Inter, sans-serif';
                ctx.fillText(MODES[r.idx].label, r.x + r.w / 2, r.y + 22);
            }

            ctx.fillStyle = '#fde047';
            ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText('Press SPACE or Click to Serve', W / 2, 310);
        }

        if (state === 'gameover') {
            ctx.fillStyle = 'rgba(5, 8, 17, 0.86)';
            ctx.fillRect(0, 0, W, H);
            const is2P = MODES[modeIndex].id === '2p';
            const title = is2P ? (winner === 'p1' ? 'PLAYER 1 WINS!' : 'PLAYER 2 WINS!') : (winner === 'p1' ? 'MATCH VICTORY!' : 'DEFEAT!');
            ctx.fillStyle = winner === 'p1' ? '#38bdf8' : '#fb7185';
            ctx.font = '900 40px Outfit, sans-serif';
            ctx.fillText(title, W / 2, 145);
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText(`Sets: ${p1.score} - ${p2.score}   |   Max Rally: ${maxRally}   |   Score: ${arcadeScore}`, W / 2, 198);
            if (newRecord) {
                ctx.fillStyle = '#fde047';
                ctx.font = 'bold 16px Inter, sans-serif';
                ctx.fillText('🏆 NEW HIGH SCORE!', W / 2, 232);
            }
            ctx.fillStyle = '#94a3b8';
            ctx.font = 'bold 16px Inter, sans-serif';
            ctx.fillText('Press SPACE / R or Click to Play Again', W / 2, 285);
        }

        if (utils.paused && state === 'playing') {
            ctx.fillStyle = 'rgba(5, 8, 17, 0.72)';
            ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = '#fff';
            ctx.font = '900 36px Outfit, sans-serif';
            ctx.fillText('PAUSED', W / 2, H / 2);
            ctx.font = '14px Inter, sans-serif';
            ctx.fillStyle = '#94a3b8';
            ctx.fillText('Press P or Resume to continue', W / 2, H / 2 + 32);
        }

        ctx.restore();
    }

    function loop() {
        update();
        draw();
        window.currentGameLoop = requestAnimationFrame(loop);
    }
    loop();
};
