window.initRacingGame = () => {
    const canvas = document.getElementById('racingCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const utils = window.gameUtils;

    const W = canvas.width; // 420
    const H = canvas.height; // 600
    const SHOULDER = 48;
    const ROAD_W = W - SHOULDER * 2; // 324
    const LANES = 4;
    const LANE_W = ROAD_W / LANES; // 81

    // Pre-bake grainy asphalt texture
    const roadTex = document.createElement('canvas');
    roadTex.width = 96; roadTex.height = 96;
    const rctx = roadTex.getContext('2d');
    rctx.fillStyle = '#1f232b';
    rctx.fillRect(0, 0, 96, 96);
    for (let i = 0; i < 650; i++) {
        const v = 22 + Math.floor(Math.random() * 24);
        rctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
        rctx.fillRect(Math.random() * 96, Math.random() * 96, 1.5, 1.5);
    }
    const roadPattern = ctx.createPattern(roadTex, 'repeat');

    let player, obstacles, pickups, particles, smokeParticles, skidMarks, floatingTexts, roadOffset, lamps;
    let score, speedMult, frames, nitro, hasShield, isGameOver, newRecord, shake, spawnCooldown;
    const keys = {};

    function laneCenterX(laneIdx) {
        return SHOULDER + laneIdx * LANE_W + LANE_W / 2;
    }

    function resetGame() {
        player = {
            x: W / 2 - 20, y: H - 108,
            w: 40, h: 70,
            vx: 0, tilt: 0,
            braking: false, boosting: false
        };
        obstacles = []; pickups = []; particles = []; smokeParticles = []; skidMarks = []; floatingTexts = [];
        lamps = [];
        for (let y = 0; y < H + 200; y += 180) lamps.push({ y });
        roadOffset = 0; score = 0; speedMult = 1; frames = 0;
        nitro = 100; hasShield = false; isGameOver = false; newRecord = false;
        shake = 0; spawnCooldown = 28;
    }

    function spawnParticles(x, y, color, count = 14, speed = 4) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = 1 + Math.random() * speed;
            particles.push({
                x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                life: 1, decay: 0.028 + Math.random() * 0.03,
                size: 2 + Math.random() * 3.5, color
            });
        }
    }

    function spawnSmoke(x, y, count = 2, dark = false) {
        for (let i = 0; i < count; i++) {
            smokeParticles.push({
                x: x + (Math.random() * 8 - 4),
                y: y + (Math.random() * 6 - 3),
                vx: (Math.random() - 0.5) * 0.9,
                vy: 1.5 + Math.random() * 1.5,
                r: 4 + Math.random() * 5,
                life: 0.7,
                dark
            });
        }
    }

    function addText(x, y, text, color = '#fff') {
        floatingTexts.push({ x, y, text, color, life: 1 });
    }

    function spawnWave() {
        const recentTopLanes = new Set(obstacles.filter(o => o.y < 145).map(o => o.lane));
        const availableLanes = [0, 1, 2, 3].filter(l => !recentTopLanes.has(l));
        if (availableLanes.length <= 1) return;

        const count = (availableLanes.length >= 3 && Math.random() < 0.35 + Math.min(0.3, speedMult * 0.08)) ? 2 : 1;
        for (let c = 0; c < count; c++) {
            if (availableLanes.length <= 1) break;
            const pickIdx = Math.floor(Math.random() * availableLanes.length);
            const lane = availableLanes.splice(pickIdx, 1)[0];

            const roll = Math.random();
            let type = 'sedan', w = 40, h = 68, spd = 3.2 + Math.random() * 1.0, paint = '#b91c1c', hi = '#ef4444';
            if (roll > 0.72) {
                type = 'truck'; w = 46; h = 104; spd = 2.3 + Math.random() * 0.6; paint = '#475569'; hi = '#94a3b8';
            } else if (roll > 0.44) {
                type = 'racer'; w = 38; h = 66; spd = 4.2 + Math.random() * 1.1; paint = '#b45309'; hi = '#f59e0b';
            } else if (roll < 0.18) {
                type = 'sedan'; paint = '#334155'; hi = '#64748b';
            }

            obstacles.push({
                lane, x: laneCenterX(lane) - w / 2, y: -h - Math.random() * 35,
                w, h, speed: spd, type, paint, hi, nearMissed: false
            });
        }

        if (Math.random() < 0.32 && availableLanes.length > 0) {
            const pLane = availableLanes[Math.floor(Math.random() * availableLanes.length)];
            const pRoll = Math.random();
            let pType = 'COIN', pColor = '#fbbf24', label = '$';
            if (pRoll > 0.76 && !hasShield) { pType = 'SHIELD'; pColor = '#38bdf8'; label = '🛡'; }
            else if (pRoll > 0.45) { pType = 'NITRO'; pColor = '#f97316'; label = '⚡'; }
            pickups.push({ x: laneCenterX(pLane), y: -30, r: 14, type: pType, color: pColor, label, pulse: 0 });
        }
    }

    const onKeyDown = (e) => {
        keys[e.key] = true; keys[e.code] = true;
        if (isGameOver && (e.code === 'Space' || e.key === 'r' || e.key === 'R' || e.key === 'Enter')) resetGame();
        else if (!isGameOver && (e.key === 'r' || e.key === 'R')) resetGame();
    };
    const onKeyUp = (e) => { keys[e.key] = false; keys[e.code] = false; };
    const onClick = () => { if (isGameOver) resetGame(); };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('click', onClick);

    utils.registerCleanup(() => {
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('keyup', onKeyUp);
        canvas.removeEventListener('click', onClick);
    });

    function update() {
        if (utils.paused || isGameOver) return;
        frames++;

        if (shake > 0) shake *= 0.86;
        if (shake < 0.2) shake = 0;

        const left = keys['ArrowLeft'] || keys['a'] || keys['A'];
        const right = keys['ArrowRight'] || keys['d'] || keys['D'];
        const up = keys['ArrowUp'] || keys['w'] || keys['W'];
        const down = keys['ArrowDown'] || keys['s'] || keys['S'];
        const wantBoost = keys['Space'] || keys[' '] || keys['Shift'];

        let targetVx = 0;
        if (left) targetVx = -6.2;
        if (right) targetVx = 6.2;
        player.vx += (targetVx - player.vx) * 0.34;
        player.x += player.vx;
        player.x = Math.max(SHOULDER + 6, Math.min(W - SHOULDER - player.w - 6, player.x));
        player.tilt = player.vx * 0.032;

        // Tire skid marks on hard swerve or braking
        if ((Math.abs(player.vx) > 4.2 || down) && frames % 2 === 0) {
            skidMarks.push({ x1: player.x + 7, x2: player.x + player.w - 7, y: player.y + player.h - 10, life: 0.55 });
            if (down && frames % 4 === 0) spawnSmoke(player.x + player.w / 2, player.y + player.h - 4, 1, false);
        }

        player.braking = !!down;
        if (up) player.y = Math.max(H - 175, player.y - 2.2);
        else if (down) player.y = Math.min(H - 85, player.y + 2.5);
        else player.y += ((H - 108) - player.y) * 0.06;

        if (wantBoost && nitro > 2) {
            player.boosting = true;
            nitro = Math.max(0, nitro - 1.15);
            if (frames % 2 === 0) {
                spawnParticles(player.x + 11, player.y + player.h + 2, '#38bdf8', 2, 2);
                spawnParticles(player.x + player.w - 11, player.y + player.h + 2, '#f97316', 2, 2);
            }
        } else {
            player.boosting = false;
            nitro = Math.min(100, nitro + 0.14);
        }

        const baseMult = 1 + Math.min(2.4, frames / 1600);
        const throttleOffset = up ? 0.35 : (down ? -0.3 : 0);
        const boostOffset = player.boosting ? 1.45 : 0;
        speedMult = Math.max(0.75, baseMult + throttleOffset + boostOffset);

        if (frames % 12 === 0) score += Math.floor(2 * speedMult);

        const scrollDy = 6.5 * speedMult;
        roadOffset = (roadOffset + scrollDy) % 56;
        lamps.forEach(l => {
            l.y += scrollDy;
            if (l.y > H + 120) l.y = -120;
        });
        for (let i = skidMarks.length - 1; i >= 0; i--) {
            skidMarks[i].y += scrollDy;
            skidMarks[i].life -= 0.012;
            if (skidMarks[i].y > H + 20 || skidMarks[i].life <= 0) skidMarks.splice(i, 1);
        }

        spawnCooldown -= speedMult;
        if (spawnCooldown <= 0) {
            spawnWave();
            spawnCooldown = Math.max(36, 82 - baseMult * 14);
        }

        for (let i = pickups.length - 1; i >= 0; i--) {
            const p = pickups[i];
            p.y += 4.2 * speedMult;
            p.pulse += 0.12;
            if (p.x + p.r > player.x && p.x - p.r < player.x + player.w &&
                p.y + p.r > player.y && p.y - p.r < player.y + player.h) {
                utils.sfx.play(p.type === 'COIN' ? 'coin' : 'powerup');
                spawnParticles(p.x, p.y, p.color, 14, 3);
                if (p.type === 'COIN') { score += 50; addText(p.x, p.y, '+50', '#fbbf24'); }
                else if (p.type === 'NITRO') { nitro = Math.min(100, nitro + 42); addText(p.x, p.y, '+NITRO!', '#f97316'); }
                else if (p.type === 'SHIELD') { hasShield = true; addText(p.x, p.y, 'SHIELD ON!', '#38bdf8'); }
                pickups.splice(i, 1);
                continue;
            }
            if (p.y > H + 40) pickups.splice(i, 1);
        }

        for (let i = obstacles.length - 1; i >= 0; i--) {
            const obs = obstacles[i];
            obs.y += obs.speed * speedMult;

            if (!obs.nearMissed) {
                const overlapY = player.y < obs.y + obs.h && player.y + player.h > obs.y;
                const gapX = Math.max(obs.x - (player.x + player.w), player.x - (obs.x + obs.w));
                if (overlapY && gapX > 0 && gapX < 18) {
                    obs.nearMissed = true;
                    score += 25;
                    utils.sfx.play('dash');
                    addText(player.x + player.w / 2, player.y - 10, 'NEAR MISS +25!', '#fde047');
                }
            }

            if (player.x + 4 < obs.x + obs.w - 3 && player.x + player.w - 4 > obs.x + 3 &&
                player.y + 4 < obs.y + obs.h - 3 && player.y + player.h - 4 > obs.y + 3) {
                if (player.boosting) {
                    score += 50; shake = 8; utils.sfx.play('heavy');
                    spawnParticles(obs.x + obs.w / 2, obs.y + obs.h / 2, '#f97316', 20, 5);
                    spawnSmoke(obs.x + obs.w / 2, obs.y + obs.h / 2, 6, true);
                    addText(obs.x + obs.w / 2, obs.y, 'SMASH +50!', '#38bdf8');
                    obstacles.splice(i, 1);
                    continue;
                } else if (hasShield) {
                    hasShield = false; shake = 10; utils.sfx.play('block');
                    spawnParticles(player.x + player.w / 2, player.y + player.h / 2, '#38bdf8', 22, 5);
                    addText(player.x + player.w / 2, player.y - 10, 'SHIELD SAVED!', '#38bdf8');
                    obstacles.splice(i, 1);
                    continue;
                } else {
                    isGameOver = true; shake = 18;
                    utils.sfx.play('explosion');
                    spawnParticles(player.x + player.w / 2, player.y + player.h / 2, '#f97316', 34, 6);
                    spawnSmoke(player.x + player.w / 2, player.y + player.h / 2, 12, true);
                    newRecord = utils.highScore.set('racing', score);
                    return;
                }
            }

            if (obs.y > H + 120) {
                score += 10;
                obstacles.splice(i, 1);
            }
        }

        for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.x += pt.vx; pt.y += pt.vy; pt.life -= pt.decay;
            if (pt.life <= 0) particles.splice(i, 1);
        }
        for (let i = smokeParticles.length - 1; i >= 0; i--) {
            const s = smokeParticles[i];
            s.x += s.vx; s.y += s.vy; s.r += 0.22; s.life -= 0.02;
            if (s.life <= 0) smokeParticles.splice(i, 1);
        }
        for (let i = floatingTexts.length - 1; i >= 0; i--) {
            const ft = floatingTexts[i];
            ft.y -= 0.9; ft.life -= 0.022;
            if (ft.life <= 0) floatingTexts.splice(i, 1);
        }
    }

    function drawRealisticVehicle(v, isPlayer) {
        const { x, y, w, h } = v;
        const tilt = isPlayer ? v.tilt : 0;
        const paint = isPlayer ? (v.boosting ? '#ea580c' : '#0284c7') : v.paint;
        const hi = isPlayer ? (v.boosting ? '#fdba74' : '#38bdf8') : v.hi;

        ctx.save();
        ctx.translate(x + w / 2, y + h / 2);
        ctx.rotate(tilt);

        // Volumetric Headlight Cones onto asphalt
        if (isPlayer) {
            const beam = ctx.createLinearGradient(0, -h / 2, 0, -h / 2 - 135);
            beam.addColorStop(0, 'rgba(224, 242, 254, 0.34)');
            beam.addColorStop(1, 'rgba(224, 242, 254, 0)');
            ctx.fillStyle = beam;
            ctx.beginPath();
            ctx.moveTo(-w * 0.36, -h / 2 + 2);
            ctx.lineTo(-w * 1.15, -h / 2 - 135);
            ctx.lineTo(w * 1.15, -h / 2 - 135);
            ctx.lineTo(w * 0.36, -h / 2 + 2);
            ctx.fill();
        } else {
            // Oncoming traffic headlights pointing downward
            const beam = ctx.createLinearGradient(0, h / 2, 0, h / 2 + 85);
            beam.addColorStop(0, 'rgba(254, 249, 195, 0.25)');
            beam.addColorStop(1, 'rgba(254, 249, 195, 0)');
            ctx.fillStyle = beam;
            ctx.beginPath();
            ctx.moveTo(-w * 0.35, h / 2 - 2);
            ctx.lineTo(-w * 0.85, h / 2 + 85);
            ctx.lineTo(w * 0.85, h / 2 + 85);
            ctx.lineTo(w * 0.35, h / 2 - 2);
            ctx.fill();
        }

        // Ground Drop Shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.beginPath();
        ctx.roundRect(-w / 2 + 5, -h / 2 + 6, w, h, 9);
        ctx.fill();

        // 4 Rubber Tires
        ctx.fillStyle = '#09090b';
        ctx.fillRect(-w / 2 - 2, -h / 2 + 10, 4, 14);
        ctx.fillRect(w / 2 - 2, -h / 2 + 10, 4, 14);
        ctx.fillRect(-w / 2 - 2, h / 2 - 24, 4, 14);
        ctx.fillRect(w / 2 - 2, h / 2 - 24, 4, 14);

        if (!isPlayer && v.type === 'truck') {
            // Articulated Cargo Trailer (top) + Tractor Cab (bottom, oncoming)
            const trGrad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
            trGrad.addColorStop(0, '#334155');
            trGrad.addColorStop(0.5, '#cbd5e1');
            trGrad.addColorStop(1, '#475569');
            ctx.fillStyle = trGrad;
            ctx.beginPath();
            ctx.roundRect(-w / 2, -h / 2, w, h - 30, 4);
            ctx.fill();

            // Trailer roof ribs
            ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
            for (let ry = -h / 2 + 8; ry < h / 2 - 36; ry += 10) {
                ctx.fillRect(-w / 2 + 4, ry, w - 8, 2);
            }

            // Cab
            ctx.fillStyle = '#991b1b';
            ctx.beginPath();
            ctx.roundRect(-w / 2 + 2, h / 2 - 26, w - 4, 26, 6);
            ctx.fill();

            // Cab windshield
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(-w / 2 + 6, h / 2 - 12, w - 12, 8);
            ctx.fillStyle = '#fef08a';
            ctx.fillRect(-w / 2 + 5, h / 2 - 3, 7, 3);
            ctx.fillRect(w / 2 - 12, h / 2 - 3, 7, 3);
            ctx.restore();
            return;
        }

        // Side Mirrors
        ctx.fillStyle = paint;
        ctx.fillRect(-w / 2 - 3, isPlayer ? -10 : 4, 4, 5);
        ctx.fillRect(w / 2 - 1, isPlayer ? -10 : 4, 4, 5);

        // Metallic Car Body Gradient
        const bodyGrad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
        bodyGrad.addColorStop(0, hi);
        bodyGrad.addColorStop(0.5, paint);
        bodyGrad.addColorStop(1, '#090d16');
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.roundRect(-w / 2, -h / 2, w, h, 9);
        ctx.fill();

        // Hood / Roof Contour Highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1;
        ctx.stroke();

        if (isPlayer) {
            // Dual GT Racing Stripes
            ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
            ctx.fillRect(-4, -h / 2 + 2, 3, h - 4);
            ctx.fillRect(1, -h / 2 + 2, 3, h - 4);

            // Cabin & Glass Windshield with reflection
            ctx.fillStyle = '#0f172a';
            ctx.beginPath();
            ctx.roundRect(-w / 2 + 5, -16, w - 10, 32, 5);
            ctx.fill();
            // Roof panel
            ctx.fillStyle = paint;
            ctx.beginPath();
            ctx.roundRect(-w / 2 + 7, -4, w - 14, 14, 3);
            ctx.fill();
            // Windshield glass glint
            ctx.fillStyle = 'rgba(186, 230, 253, 0.35)';
            ctx.beginPath();
            ctx.moveTo(-w / 2 + 7, -14);
            ctx.lineTo(w / 2 - 9, -14);
            ctx.lineTo(-w / 2 + 12, -5);
            ctx.fill();

            // Rear Spoiler
            ctx.fillStyle = '#09090b';
            ctx.fillRect(-w / 2 + 2, h / 2 - 6, w - 4, 4);

            // Headlights
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(-w / 2 + 4, -h / 2, 8, 3);
            ctx.fillRect(w / 2 - 12, -h / 2, 8, 3);

            // Brake / Taillights
            ctx.fillStyle = v.braking ? '#ff003c' : '#dc2626';
            ctx.shadowBlur = v.braking ? 14 : 6;
            ctx.shadowColor = '#ef4444';
            ctx.fillRect(-w / 2 + 4, h / 2 - 3, 9, 3);
            ctx.fillRect(w / 2 - 13, h / 2 - 3, 9, 3);
        } else {
            // Oncoming traffic cabin
            ctx.fillStyle = '#0f172a';
            ctx.beginPath();
            ctx.roundRect(-w / 2 + 5, -14, w - 10, 30, 5);
            ctx.fill();
            ctx.fillStyle = paint;
            ctx.beginPath();
            ctx.roundRect(-w / 2 + 7, -10, w - 14, 14, 3);
            ctx.fill();
            // Front windshield reflection
            ctx.fillStyle = 'rgba(255,255,255,0.2)';
            ctx.fillRect(-w / 2 + 7, 5, w - 14, 4);

            // Headlights (bottom) & Taillights (top)
            ctx.fillStyle = '#fef9c3';
            ctx.fillRect(-w / 2 + 4, h / 2 - 3, 8, 3);
            ctx.fillRect(w / 2 - 12, h / 2 - 3, 8, 3);
            ctx.fillStyle = '#b91c1c';
            ctx.fillRect(-w / 2 + 4, -h / 2, 8, 3);
            ctx.fillRect(w / 2 - 12, -h / 2, 8, 3);
        }

        ctx.restore();
    }

    function draw() {
        ctx.save();
        if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

        // Dark roadside embankment
        ctx.fillStyle = '#0b1016';
        ctx.fillRect(0, 0, W, H);

        // Textured Asphalt
        ctx.save();
        ctx.translate(0, roadOffset);
        ctx.fillStyle = roadPattern || '#1f232b';
        ctx.fillRect(SHOULDER, -56, ROAD_W, H + 112);
        ctx.restore();

        // Concrete Jersey Barriers & Metal Guardrail Posts
        ctx.fillStyle = '#334155';
        ctx.fillRect(SHOULDER - 8, 0, 8, H);
        ctx.fillRect(W - SHOULDER, 0, 8, H);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(SHOULDER - 3, 0, 3, H);
        ctx.fillRect(W - SHOULDER, 0, 3, H);

        // Solid edge lines
        ctx.fillStyle = 'rgba(248, 250, 252, 0.7)';
        ctx.fillRect(SHOULDER + 2, 0, 2, H);
        ctx.fillRect(W - SHOULDER - 4, 0, 2, H);

        // Dashed lane markings & reflective cat's-eye studs
        for (let l = 1; l < LANES; l++) {
            const lx = SHOULDER + l * LANE_W - 1.5;
            for (let y = -56 + roadOffset; y < H; y += 56) {
                ctx.fillStyle = 'rgba(241, 245, 249, 0.55)';
                ctx.fillRect(lx, y, 3, 26);
                ctx.fillStyle = 'rgba(253, 224, 71, 0.75)';
                ctx.fillRect(lx, y + 36, 3, 3);
            }
        }

        // Tire Skid Marks
        for (const sm of skidMarks) {
            ctx.fillStyle = `rgba(5, 5, 8, ${sm.life * 0.5})`;
            ctx.fillRect(sm.x1, sm.y, 4, 14);
            ctx.fillRect(sm.x2, sm.y, 4, 14);
        }

        // Overhead Streetlamps + Warm Light Pools on Asphalt
        for (const l of lamps) {
            const poolL = ctx.createRadialGradient(SHOULDER + 45, l.y, 8, SHOULDER + 45, l.y, 125);
            poolL.addColorStop(0, 'rgba(251, 191, 36, 0.14)');
            poolL.addColorStop(1, 'rgba(251, 191, 36, 0)');
            ctx.fillStyle = poolL;
            ctx.fillRect(SHOULDER, l.y - 125, ROAD_W, 250);

            // Lamp poles on shoulders
            ctx.fillStyle = '#475569';
            ctx.fillRect(18, l.y - 3, 26, 5);
            ctx.fillRect(W - 44, l.y - 3, 26, 5);
            ctx.fillStyle = '#fef08a';
            ctx.fillRect(40, l.y - 4, 6, 7);
            ctx.fillRect(W - 46, l.y - 4, 6, 7);
        }

        // Pickups
        for (const p of pickups) {
            const scale = 1 + Math.sin(p.pulse) * 0.1;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.scale(scale, scale);
            ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.arc(0, 0, p.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.font = 'bold 13px Inter, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(p.label, 0, 1);
            ctx.restore();
        }

        // Traffic
        for (const obs of obstacles) drawRealisticVehicle(obs, false);

        // Player
        if (!isGameOver) {
            if (hasShield || player.boosting) {
                ctx.save();
                ctx.strokeStyle = player.boosting ? '#f97316' : '#38bdf8';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.ellipse(player.x + player.w / 2, player.y + player.h / 2, 30, 44, player.tilt, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
            drawRealisticVehicle(player, true);
        }

        // Smoke & Sparks
        for (const s of smokeParticles) {
            ctx.fillStyle = s.dark ? `rgba(30, 30, 35, ${s.life})` : `rgba(203, 213, 225, ${s.life * 0.45})`;
            ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
        }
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

        // Top HUD
        ctx.fillStyle = 'rgba(11, 16, 22, 0.88)';
        ctx.fillRect(0, 0, W, 56);
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
        ctx.beginPath(); ctx.moveTo(0, 56); ctx.lineTo(W, 56); ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 16px Inter, sans-serif';
        ctx.fillText(`SCORE: ${score}`, 14, 24);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '12px Inter, sans-serif';
        ctx.fillText(`BEST: ${utils.highScore.get('racing')}`, 14, 43);

        const kmh = Math.floor(110 * speedMult);
        ctx.textAlign = 'center';
        ctx.fillStyle = player.boosting ? '#f97316' : '#38bdf8';
        ctx.font = '900 16px Outfit, sans-serif';
        ctx.fillText(`${kmh} KM/H`, W / 2 + 12, 24);

        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(W - 124, 14, 110, 12);
        ctx.fillStyle = player.boosting ? '#fbbf24' : '#f97316';
        ctx.fillRect(W - 124, 14, (nitro / 100) * 110, 12);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#cbd5e1';
        ctx.font = 'bold 10px Inter, sans-serif';
        ctx.fillText(hasShield ? '🛡 SHIELD READY  |  NITRO' : 'NITRO (SPACE)', W - 14, 43);

        if (isGameOver) {
            ctx.fillStyle = 'rgba(9, 12, 18, 0.84)';
            ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#f43f5e';
            ctx.font = '900 42px Outfit, sans-serif';
            ctx.fillText('CRASHED!', W / 2, H / 2 - 42);
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText(`Final Score: ${score}`, W / 2, H / 2 + 4);
            if (newRecord) {
                ctx.fillStyle = '#fde047';
                ctx.font = 'bold 16px Inter, sans-serif';
                ctx.fillText('🏆 NEW HIGH SCORE!', W / 2, H / 2 + 36);
            }
            ctx.fillStyle = '#94a3b8';
            ctx.font = 'bold 15px Inter, sans-serif';
            ctx.fillText('Press SPACE / R or Click to Race Again', W / 2, H / 2 + 80);
        }

        if (utils.paused && !isGameOver) {
            ctx.fillStyle = 'rgba(9, 12, 18, 0.72)';
            ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#fff';
            ctx.font = '900 36px Outfit, sans-serif';
            ctx.fillText('PAUSED', W / 2, H / 2);
            ctx.font = '14px Inter, sans-serif';
            ctx.fillStyle = '#94a3b8';
            ctx.fillText('Press P or Resume to continue', W / 2, H / 2 + 32);
        }

        ctx.restore();
    }

    resetGame();

    function loop() {
        update();
        draw();
        window.currentGameLoop = requestAnimationFrame(loop);
    }
    loop();
};
