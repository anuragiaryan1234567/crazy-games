window.initSurvivalGame = () => {
    const canvas = document.getElementById('survivalCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const utils = window.gameUtils;

    const W = canvas.width; // 800
    const H = canvas.height; // 500
    const HUD_H = 42;

    // Pre-bake concrete compound floor texture
    const concTex = document.createElement('canvas');
    concTex.width = 96; concTex.height = 96;
    const cctx = concTex.getContext('2d');
    cctx.fillStyle = '#1e2420';
    cctx.fillRect(0, 0, 96, 96);
    for (let i = 0; i < 450; i++) {
        const v = 26 + Math.floor(Math.random() * 18);
        cctx.fillStyle = `rgb(${v},${v + 4},${v + 1})`;
        cctx.fillRect(Math.random() * 96, Math.random() * 96, 2, 2);
    }
    cctx.strokeStyle = 'rgba(0,0,0,0.22)';
    cctx.strokeRect(0, 0, 96, 96);
    const floorPattern = ctx.createPattern(concTex, 'repeat');

    // Offscreen darkness mask for tactical flashlight cone
    const darkCanvas = document.createElement('canvas');
    darkCanvas.width = W;
    darkCanvas.height = H - HUD_H;
    const dctx = darkCanvas.getContext('2d');

    const crates = [
        { x: 180, y: 155, w: 54, h: 54 },
        { x: 566, y: 155, w: 54, h: 54 },
        { x: 180, y: 345, w: 54, h: 54 },
        { x: 566, y: 345, w: 54, h: 54 },
        { x: 374, y: 245, w: 52, h: 52 }
    ];

    let player, bullets, zombies, pickups, casings, particles, stains, floatingTexts;
    let score, wave, zombiesToSpawn, spawnTimer, shake, isGameOver, newRecord, deathDelay, frameCount;
    const keys = {};
    const mouse = { x: W / 2, y: H / 2, down: false };

    function resetGame() {
        player = {
            x: 110, y: H / 2 + 20,
            r: 14,
            angle: 0,
            hp: 100, maxHp: 100,
            weapon: 'rifle', // 'rifle' | 'shotgun'
            mag: 24, maxMag: 24,
            reloadTimer: 0,
            shotgunAmmo: 0,
            grenades: 2,
            fireCooldown: 0,
            muzzleFlash: 0,
            invulnTimer: 30
        };
        bullets = []; zombies = []; pickups = []; casings = []; particles = []; stains = []; floatingTexts = [];
        score = 0; wave = 1; zombiesToSpawn = 8; spawnTimer = 35;
        shake = 0; isGameOver = false; newRecord = false; deathDelay = 0; frameCount = 0;
    }

    function spawnParticles(x, y, color, count = 10, speed = 3.5) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = 0.8 + Math.random() * speed;
            particles.push({
                x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                life: 1, decay: 0.03 + Math.random() * 0.03,
                size: 2 + Math.random() * 2.5, color
            });
        }
    }

    function addText(x, y, text, color = '#fff') {
        floatingTexts.push({ x, y, text, color, life: 1 });
    }

    function circleRectCollide(cx, cy, cr, r) {
        const nx = Math.max(r.x, Math.min(cx, r.x + r.w));
        const ny = Math.max(r.y, Math.min(cy, r.y + r.h));
        return Math.hypot(cx - nx, cy - ny) < cr;
    }

    function moveWithCrates(entity, dx, dy) {
        entity.x = Math.max(entity.r + 8, Math.min(W - entity.r - 8, entity.x + dx));
        for (const c of crates) {
            if (circleRectCollide(entity.x, entity.y, entity.r, c)) {
                entity.x -= dx;
                break;
            }
        }
        entity.y = Math.max(HUD_H + entity.r + 8, Math.min(H - entity.r - 8, entity.y + dy));
        for (const c of crates) {
            if (circleRectCollide(entity.x, entity.y, entity.r, c)) {
                entity.y -= dy;
                break;
            }
        }
    }

    function spawnZombie() {
        const edge = Math.floor(Math.random() * 4);
        let x, y;
        if (edge === 0) { x = Math.random() * W; y = HUD_H + 10; }
        else if (edge === 1) { x = W - 10; y = HUD_H + Math.random() * (H - HUD_H); }
        else if (edge === 2) { x = Math.random() * W; y = H - 10; }
        else { x = 10; y = HUD_H + Math.random() * (H - HUD_H); }

        const roll = Math.random();
        let kind = 'walker', r = 14, hp = 2 + Math.floor(wave * 0.5), speed = 1.25 + Math.min(0.9, wave * 0.08), color = '#4d7c0f';
        if (wave >= 3 && roll > 0.8) {
            kind = 'brute'; r = 20; hp = 7 + wave * 2; speed = 0.95; color = '#7e22ce';
        } else if (wave >= 2 && roll > 0.55) {
            kind = 'runner'; r = 12; hp = 2 + Math.floor(wave * 0.35); speed = 2.15 + Math.min(0.8, wave * 0.06); color = '#be123c';
        }

        zombies.push({ x, y, r, hp, maxHp: hp, speed, kind, color, angle: 0, flash: 0 });
    }

    function maybeDropPickup(x, y) {
        if (Math.random() > 0.24) return;
        const r = Math.random();
        let type = 'MEDKIT', color = '#22c55e', label = '+HP';
        if (r > 0.65) { type = 'SHOTGUN'; color = '#f97316'; label = 'SG'; }
        else if (r > 0.38) { type = 'GRENADE'; color = '#fde047'; label = '💣'; }
        pickups.push({ x, y, r: 13, type, color, label, life: 700 });
    }

    function triggerReload() {
        if (player.reloadTimer > 0 || player.mag === player.maxMag) return;
        player.reloadTimer = 55;
        utils.sfx.play('block');
        addText(player.x, player.y - 22, 'RELOADING...', '#fde047');
    }

    function throwGrenade() {
        if (player.grenades <= 0 || isGameOver || utils.paused) return;
        player.grenades--;
        const gx = Math.max(25, Math.min(W - 25, player.x + Math.cos(player.angle) * 125));
        const gy = Math.max(HUD_H + 25, Math.min(H - 25, player.y + Math.sin(player.angle) * 125));
        shake = 15;
        utils.sfx.play('explosion');
        spawnParticles(gx, gy, '#f97316', 32, 6);
        spawnParticles(gx, gy, '#fde047', 18, 4);
        addText(gx, gy - 16, 'BOOM!', '#fde047');

        for (let i = zombies.length - 1; i >= 0; i--) {
            const z = zombies[i];
            if (Math.hypot(z.x - gx, z.y - gy) < 120) {
                z.hp -= 12;
                z.flash = 8;
                if (z.hp <= 0) {
                    score += z.kind === 'brute' ? 60 : 25;
                    stains.push({ x: z.x, y: z.y, r: z.r + 4 });
                    if (stains.length > 40) stains.shift();
                    zombies.splice(i, 1);
                }
            }
        }
    }

    function shoot() {
        if (player.fireCooldown > 0 || player.reloadTimer > 0) return;

        if (player.weapon === 'shotgun') {
            if (player.shotgunAmmo <= 0) {
                player.weapon = 'rifle';
                addText(player.x, player.y - 22, 'OUT OF SHELLS -> RIFLE', '#94a3b8');
                return;
            }
            player.shotgunAmmo--;
            player.fireCooldown = 26;
            player.muzzleFlash = 5;
            shake = 4;
            utils.sfx.play('heavy');
            for (let k = -2; k <= 2; k++) {
                const a = player.angle + k * 0.11 + (Math.random() - 0.5) * 0.04;
                bullets.push({
                    x: player.x + Math.cos(player.angle) * 18,
                    y: player.y + Math.sin(player.angle) * 18,
                    vx: Math.cos(a) * 13, vy: Math.sin(a) * 13,
                    dmg: 2, life: 36
                });
            }
        } else {
            if (player.mag <= 0) {
                triggerReload();
                return;
            }
            player.mag--;
            player.fireCooldown = 8;
            player.muzzleFlash = 3;
            utils.sfx.play('slash');
            const spread = (Math.random() - 0.5) * 0.06;
            const a = player.angle + spread;
            bullets.push({
                x: player.x + Math.cos(player.angle) * 20,
                y: player.y + Math.sin(player.angle) * 20,
                vx: Math.cos(a) * 14.5, vy: Math.sin(a) * 14.5,
                dmg: 1.5, life: 55
            });
            if (player.mag === 0) triggerReload();
        }

        // Eject spinning brass casing
        const sideAng = player.angle + Math.PI / 2;
        casings.push({
            x: player.x + Math.cos(player.angle) * 8,
            y: player.y + Math.sin(player.angle) * 8,
            vx: Math.cos(sideAng) * (1.8 + Math.random()),
            vy: Math.sin(sideAng) * (1.8 + Math.random()),
            life: 1
        });
    }

    const onKeyDown = (e) => {
        keys[e.key] = true; keys[e.code] = true;
        if (isGameOver) {
            if (deathDelay <= 0 && (e.code === 'Space' || e.key === 'r' || e.key === 'R' || e.key === 'Enter')) resetGame();
            return;
        }
        if (e.key === 'r' || e.key === 'R') triggerReload();
        else if (e.code === 'Space' || e.key === 'g' || e.key === 'G') throwGrenade();
        else if (e.key === '1') player.weapon = 'rifle';
        else if (e.key === '2' || e.key === 'q' || e.key === 'Q') {
            if (player.weapon === 'rifle' && player.shotgunAmmo > 0) player.weapon = 'shotgun';
            else player.weapon = 'rifle';
        }
    };
    const onKeyUp = (e) => { keys[e.key] = false; keys[e.code] = false; };
    const onMouseMove = (e) => {
        const rect = canvas.getBoundingClientRect();
        mouse.x = (e.clientX - rect.left) * (W / rect.width);
        mouse.y = (e.clientY - rect.top) * (H / rect.height);
    };
    const onMouseDown = () => {
        mouse.down = true;
        if (isGameOver && deathDelay <= 0) resetGame();
    };
    const onMouseUp = () => { mouse.down = false; };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);

    utils.registerCleanup(() => {
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('keyup', onKeyUp);
        canvas.removeEventListener('mousemove', onMouseMove);
        canvas.removeEventListener('mousedown', onMouseDown);
        window.removeEventListener('mouseup', onMouseUp);
    });

    function update() {
        frameCount++;
        if (deathDelay > 0) deathDelay--;
        if (utils.paused || isGameOver) return;

        if (shake > 0) shake *= 0.85;
        if (shake < 0.2) shake = 0;

        if (player.invulnTimer > 0) player.invulnTimer--;
        if (player.fireCooldown > 0) player.fireCooldown--;
        if (player.muzzleFlash > 0) player.muzzleFlash--;
        if (player.reloadTimer > 0) {
            player.reloadTimer--;
            if (player.reloadTimer === 0) player.mag = player.maxMag;
        }

        player.angle = Math.atan2(mouse.y - player.y, mouse.x - player.x);

        let mx = 0, my = 0;
        if (keys['w'] || keys['W'] || keys['ArrowUp']) my -= 1;
        if (keys['s'] || keys['S'] || keys['ArrowDown']) my += 1;
        if (keys['a'] || keys['A'] || keys['ArrowLeft']) mx -= 1;
        if (keys['d'] || keys['D'] || keys['ArrowRight']) mx += 1;
        if (mx !== 0 || my !== 0) {
            const len = Math.hypot(mx, my);
            moveWithCrates(player, (mx / len) * 3.4, (my / len) * 3.4);
        }

        if (mouse.down) shoot();

        // Wave progression
        if (zombiesToSpawn > 0) {
            spawnTimer--;
            if (spawnTimer <= 0) {
                spawnZombie();
                zombiesToSpawn--;
                spawnTimer = Math.max(18, 52 - wave * 4);
            }
        } else if (zombies.length === 0) {
            wave++;
            score += 120;
            zombiesToSpawn = 6 + wave * 3;
            utils.sfx.play('score');
            addText(W / 2, H / 2 - 40, `WAVE ${wave} INCOMING!`, '#4ade80');
        }

        // Bullets
        for (let i = bullets.length - 1; i >= 0; i--) {
            const b = bullets[i];
            b.x += b.vx; b.y += b.vy; b.life--;
            if (b.life <= 0 || b.x < 0 || b.x > W || b.y < HUD_H || b.y > H) {
                bullets.splice(i, 1);
                continue;
            }
            let hitWall = false;
            for (const c of crates) {
                if (b.x >= c.x && b.x <= c.x + c.w && b.y >= c.y && b.y <= c.y + c.h) {
                    spawnParticles(b.x, b.y, '#fbbf24', 4, 2);
                    bullets.splice(i, 1);
                    hitWall = true;
                    break;
                }
            }
            if (hitWall) continue;

            for (let j = zombies.length - 1; j >= 0; j--) {
                const z = zombies[j];
                if (Math.hypot(b.x - z.x, b.y - z.y) < z.r + 3) {
                    z.hp -= b.dmg;
                    z.flash = 4;
                    spawnParticles(b.x, b.y, '#ef4444', 5, 2.5);
                    bullets.splice(i, 1);
                    if (z.hp <= 0) {
                        const pts = z.kind === 'brute' ? 60 : (z.kind === 'runner' ? 35 : 20);
                        score += pts;
                        utils.sfx.play('hit');
                        stains.push({ x: z.x, y: z.y, r: z.r });
                        if (stains.length > 40) stains.shift();
                        spawnParticles(z.x, z.y, '#991b1b', 12, 3);
                        addText(z.x, z.y, `+${pts}`, '#fde047');
                        maybeDropPickup(z.x, z.y);
                        zombies.splice(j, 1);
                    }
                    break;
                }
            }
        }

        // Zombies
        for (const z of zombies) {
            if (z.flash > 0) z.flash--;
            z.angle = Math.atan2(player.y - z.y, player.x - z.x);
            moveWithCrates(z, Math.cos(z.angle) * z.speed, Math.sin(z.angle) * z.speed);

            if (Math.hypot(z.x - player.x, z.y - player.y) < z.r + player.r && player.invulnTimer <= 0) {
                player.hp -= z.kind === 'brute' ? 25 : 15;
                player.invulnTimer = 35;
                shake = 10;
                utils.sfx.play('hurt');
                spawnParticles(player.x, player.y, '#ef4444', 14, 3.5);
                if (player.hp <= 0) {
                    player.hp = 0;
                    isGameOver = true;
                    deathDelay = 25;
                    utils.sfx.play('gameover');
                    newRecord = utils.highScore.set('survival', score);
                    return;
                }
            }
        }

        // Pickups
        for (let i = pickups.length - 1; i >= 0; i--) {
            const p = pickups[i];
            p.life--;
            if (p.life <= 0) { pickups.splice(i, 1); continue; }
            if (Math.hypot(p.x - player.x, p.y - player.y) < p.r + player.r) {
                utils.sfx.play('powerup');
                if (p.type === 'MEDKIT') {
                    player.hp = Math.min(player.maxHp, player.hp + 35);
                    addText(p.x, p.y, '+35 HP', '#4ade80');
                } else if (p.type === 'SHOTGUN') {
                    player.shotgunAmmo += 16;
                    player.weapon = 'shotgun';
                    addText(p.x, p.y, '+16 SHOTGUN!', '#fb923c');
                } else if (p.type === 'GRENADE') {
                    player.grenades++;
                    addText(p.x, p.y, '+1 GRENADE!', '#fde047');
                }
                pickups.splice(i, 1);
            }
        }

        for (let i = casings.length - 1; i >= 0; i--) {
            const c = casings[i];
            c.x += c.vx; c.y += c.vy; c.vx *= 0.9; c.vy *= 0.9; c.life -= 0.02;
            if (c.life <= 0) casings.splice(i, 1);
        }
        for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.x += pt.vx; pt.y += pt.vy; pt.life -= pt.decay;
            if (pt.life <= 0) particles.splice(i, 1);
        }
        for (let i = floatingTexts.length - 1; i >= 0; i--) {
            const ft = floatingTexts[i];
            ft.y -= 0.7; ft.life -= 0.022;
            if (ft.life <= 0) floatingTexts.splice(i, 1);
        }
    }

    function draw() {
        ctx.save();
        if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

        // Weathered Concrete Compound
        ctx.fillStyle = '#1e2420';
        ctx.fillRect(0, 0, W, H);
        ctx.save();
        ctx.translate(0, HUD_H);
        ctx.fillStyle = floorPattern || '#1e2420';
        ctx.fillRect(0, 0, W, H - HUD_H);
        ctx.restore();

        // Splatter marks on concrete
        for (const s of stains) {
            ctx.fillStyle = 'rgba(127, 29, 29, 0.48)';
            ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
        }

        // Brass shell casings
        for (const c of casings) {
            ctx.fillStyle = `rgba(251, 191, 36, ${c.life})`;
            ctx.fillRect(c.x, c.y, 4, 2);
        }

        // Tactical Wooden/Steel Crates with drop shadows
        for (const c of crates) {
            ctx.fillStyle = 'rgba(0,0,0,0.5)';
            ctx.fillRect(c.x + 5, c.y + 6, c.w, c.h);
            ctx.fillStyle = '#78350f';
            ctx.fillRect(c.x, c.y, c.w, c.h);
            ctx.strokeStyle = '#92400e';
            ctx.lineWidth = 3;
            ctx.strokeRect(c.x + 3, c.y + 3, c.w - 6, c.h - 6);
            ctx.beginPath();
            ctx.moveTo(c.x + 4, c.y + 4); ctx.lineTo(c.x + c.w - 4, c.y + c.h - 4);
            ctx.stroke();
        }

        // Pickups
        for (const p of pickups) {
            ctx.fillStyle = '#0f172a';
            ctx.strokeStyle = p.color; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.font = 'bold 10px Inter, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(p.label, p.x, p.y + 1);
        }

        // Zombies
        for (const z of zombies) {
            ctx.save();
            ctx.translate(z.x, z.y);
            ctx.rotate(z.angle);
            ctx.fillStyle = 'rgba(0,0,0,0.45)';
            ctx.beginPath(); ctx.arc(3, 4, z.r, 0, Math.PI * 2); ctx.fill();

            // Outstretched arms
            ctx.strokeStyle = z.flash > 0 ? '#fff' : z.color;
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.moveTo(0, -z.r * 0.7); ctx.lineTo(z.r + 5, -z.r * 0.45);
            ctx.moveTo(0, z.r * 0.7); ctx.lineTo(z.r + 5, z.r * 0.45);
            ctx.stroke();

            ctx.fillStyle = z.flash > 0 ? '#fff' : z.color;
            ctx.beginPath(); ctx.arc(0, 0, z.r, 0, Math.PI * 2); ctx.fill();
            ctx.restore();

            if (z.kind === 'brute' && z.hp < z.maxHp) {
                ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(z.x - 16, z.y - z.r - 10, 32, 4);
                ctx.fillStyle = '#a855f7'; ctx.fillRect(z.x - 16, z.y - z.r - 10, (z.hp / z.maxHp) * 32, 4);
            }
        }

        // Bullets & tracers
        for (const b of bullets) {
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(b.x, b.y);
            ctx.lineTo(b.x - b.vx * 0.7, b.y - b.vy * 0.7);
            ctx.stroke();
        }

        // Survivor Player
        ctx.save();
        ctx.translate(player.x, player.y);
        ctx.rotate(player.angle);
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.beginPath(); ctx.arc(3, 4, player.r, 0, Math.PI * 2); ctx.fill();

        // Tactical shoulders + gun barrel
        ctx.fillStyle = '#334155';
        ctx.beginPath(); ctx.ellipse(0, 0, 11, 15, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(6, -2.5, 18, 5);
        // Helmet
        ctx.fillStyle = '#475569';
        ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(4, -4, 4, 8);

        if (player.muzzleFlash > 0) {
            ctx.fillStyle = '#fef08a';
            ctx.beginPath();
            ctx.moveTo(24, 0); ctx.lineTo(36, -6); ctx.lineTo(33, 0); ctx.lineTo(36, 6);
            ctx.closePath(); ctx.fill();
        }
        ctx.restore();

        // Tactical Darkness & Flashlight Cone Overlay
        dctx.clearRect(0, 0, darkCanvas.width, darkCanvas.height);
        dctx.fillStyle = 'rgba(4, 7, 10, 0.78)';
        dctx.fillRect(0, 0, darkCanvas.width, darkCanvas.height);
        dctx.globalCompositeOperation = 'destination-out';

        const pyLocal = player.y - HUD_H;
        // Close awareness circle
        const aura = dctx.createRadialGradient(player.x, pyLocal, 25, player.x, pyLocal, 115);
        aura.addColorStop(0, 'rgba(0,0,0,1)');
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        dctx.fillStyle = aura;
        dctx.beginPath(); dctx.arc(player.x, pyLocal, 115, 0, Math.PI * 2); dctx.fill();

        // Flashlight beam cone
        const coneLen = 370;
        const coneGrad = dctx.createRadialGradient(player.x, pyLocal, 12, player.x, pyLocal, coneLen);
        coneGrad.addColorStop(0, 'rgba(0,0,0,1)');
        coneGrad.addColorStop(0.7, 'rgba(0,0,0,0.85)');
        coneGrad.addColorStop(1, 'rgba(0,0,0,0)');
        dctx.fillStyle = coneGrad;
        dctx.beginPath();
        dctx.moveTo(player.x, pyLocal);
        dctx.arc(player.x, pyLocal, coneLen, player.angle - 0.36, player.angle + 0.36);
        dctx.closePath();
        dctx.fill();
        dctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(darkCanvas, 0, HUD_H);

        // Glowing zombie eyes visible faintly in dark
        for (const z of zombies) {
            ctx.fillStyle = z.kind === 'brute' ? 'rgba(192,132,252,0.8)' : 'rgba(248,113,113,0.8)';
            ctx.beginPath();
            ctx.arc(z.x + Math.cos(z.angle - 0.3) * 6, z.y + Math.sin(z.angle - 0.3) * 6, 1.8, 0, Math.PI * 2);
            ctx.arc(z.x + Math.cos(z.angle + 0.3) * 6, z.y + Math.sin(z.angle + 0.3) * 6, 1.8, 0, Math.PI * 2);
            ctx.fill();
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

        // Top Tactical HUD
        ctx.fillStyle = '#090d10';
        ctx.fillRect(0, 0, W, HUD_H);
        ctx.textAlign = 'left';
        ctx.font = 'bold 14px Inter, sans-serif';
        ctx.fillStyle = '#4ade80';
        ctx.fillText(`WAVE ${wave}`, 14, 26);
        ctx.fillStyle = '#fff';
        ctx.fillText(`SCORE: ${score}`, 100, 26);
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`BEST: ${utils.highScore.get('survival')}`, 215, 26);

        const ammoStr = player.weapon === 'shotgun'
            ? `SHOTGUN: ${player.shotgunAmmo}`
            : (player.reloadTimer > 0 ? 'RELOADING...' : `RIFLE: ${player.mag}/${player.maxMag}`);
        ctx.fillStyle = '#fde047';
        ctx.fillText(`${ammoStr}  |  💣[G]: ${player.grenades}`, 335, 26);

        // HP bar
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(W - 144, 14, 130, 14);
        ctx.fillStyle = player.hp > 35 ? '#22c55e' : '#ef4444';
        ctx.fillRect(W - 144, 14, (player.hp / player.maxHp) * 130, 14);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 10px Inter, sans-serif';
        ctx.fillText(`HP ${player.hp}%`, W - 18, 25);

        if (isGameOver) {
            ctx.fillStyle = 'rgba(4, 7, 10, 0.86)';
            ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#ef4444';
            ctx.font = '900 42px Outfit, sans-serif';
            ctx.fillText('OVERRUN!', W / 2, H / 2 - 42);
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText(`Survived to Wave ${wave}   |   Final Score: ${score}`, W / 2, H / 2 + 2);
            if (newRecord) {
                ctx.fillStyle = '#fde047';
                ctx.font = 'bold 16px Inter, sans-serif';
                ctx.fillText('🏆 NEW HIGH SCORE!', W / 2, H / 2 + 36);
            }
            ctx.fillStyle = '#94a3b8';
            ctx.font = 'bold 15px Inter, sans-serif';
            ctx.fillText('Press SPACE / R or Click to Deploy Again', W / 2, H / 2 + 78);
        }

        if (utils.paused && !isGameOver) {
            ctx.fillStyle = 'rgba(4, 7, 10, 0.72)';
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
