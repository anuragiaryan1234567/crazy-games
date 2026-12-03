window.initShooterGame = () => {
    const canvas = document.getElementById('shooterCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const utils = window.gameUtils;

    const W = canvas.width; // 800
    const H = canvas.height; // 500

    let stars = [], nebulae = [];
    for (let i = 0; i < 95; i++) {
        stars.push({
            x: Math.random() * W,
            y: Math.random() * H,
            r: 0.6 + Math.random() * 1.8,
            spd: 0.5 + Math.random() * 2.4,
            alpha: 0.3 + Math.random() * 0.7
        });
    }
    for (let i = 0; i < 4; i++) {
        nebulae.push({
            x: Math.random() * W,
            y: Math.random() * H,
            r: 120 + Math.random() * 110,
            color: i % 2 === 0 ? 'rgba(56, 189, 248, 0.055)' : 'rgba(168, 85, 247, 0.05)'
        });
    }

    let player, bullets, enemyBullets, enemies, powerups, particles, floatingTexts;
    let score, wave, waveRemaining, spawnTimer, frameCount, shake, isGameOver, newRecord, autoFire, deathDelay;
    const keys = {};
    let mouseDown = false;

    function resetGame() {
        player = {
            x: W / 2, y: H - 70,
            w: 44, h: 48,
            vx: 0, tilt: 0,
            hp: 4, maxHp: 4,
            shield: false,
            bombs: 2,
            fireCooldown: 0,
            spreadTimer: 0,
            rapidTimer: 0,
            invulnTimer: 40
        };
        bullets = [];
        enemyBullets = [];
        enemies = [];
        powerups = [];
        particles = [];
        floatingTexts = [];
        score = 0;
        wave = 1;
        waveRemaining = 8;
        spawnTimer = 30;
        frameCount = 0;
        shake = 0;
        isGameOver = false;
        newRecord = false;
        autoFire = false;
        deathDelay = 0;
    }

    function spawnParticles(x, y, color, count = 14, speed = 4) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = 0.8 + Math.random() * speed;
            particles.push({
                x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                life: 1, decay: 0.025 + Math.random() * 0.03,
                size: 1.8 + Math.random() * 3.5, color
            });
        }
    }

    function addText(x, y, text, color = '#fff') {
        floatingTexts.push({ x, y, text, color, life: 1 });
    }

    function makeAsteroid(x, y, r, hp, speed) {
        const pts = [];
        const verts = 9;
        for (let i = 0; i < verts; i++) {
            const a = (i / verts) * Math.PI * 2;
            const rad = r * (0.76 + Math.random() * 0.34);
            pts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
        }
        return {
            kind: 'asteroid',
            x, y, r, hp, maxHp: hp,
            vx: (Math.random() - 0.5) * 1.4,
            vy: speed,
            rot: Math.random() * Math.PI * 2,
            rotSpd: (Math.random() - 0.5) * 0.05,
            pts,
            flash: 0
        };
    }

    function spawnEnemy() {
        const roll = Math.random();
        if (wave >= 3 && roll > 0.78) {
            // Heavy Cruiser
            enemies.push({
                kind: 'cruiser',
                x: 60 + Math.random() * (W - 120),
                y: -45,
                r: 26,
                hp: 5 + Math.floor(wave * 0.7),
                maxHp: 5 + Math.floor(wave * 0.7),
                vx: (Math.random() > 0.5 ? 1 : -1) * 1.2,
                vy: 1.05,
                shootTimer: 55,
                flash: 0
            });
        } else if (roll > 0.42) {
            // Fighter Drone
            enemies.push({
                kind: 'drone',
                x: 45 + Math.random() * (W - 90),
                y: -30,
                r: 17,
                hp: 2 + Math.floor(wave / 4),
                maxHp: 2 + Math.floor(wave / 4),
                vx: Math.sin(Math.random() * 6) * 2.0,
                vy: 2.1 + Math.min(1.6, wave * 0.14),
                phase: Math.random() * Math.PI * 2,
                shootTimer: 45 + Math.floor(Math.random() * 45),
                flash: 0
            });
        } else {
            // Rotating Asteroid
            const r = 18 + Math.random() * 14;
            enemies.push(makeAsteroid(
                40 + Math.random() * (W - 80),
                -r - 10,
                r,
                Math.ceil(r / 10) + Math.floor(wave / 3),
                1.6 + Math.random() * 1.4 + Math.min(1.2, wave * 0.1)
            ));
        }
    }

    function spawnBoss() {
        const bossHp = 32 + wave * 8;
        enemies.push({
            kind: 'boss',
            x: W / 2, y: -70,
            r: 52,
            hp: bossHp, maxHp: bossHp,
            vx: 2.0, vy: 1.0,
            shootTimer: 40,
            flash: 0
        });
        addText(W / 2, 120, `⚠ DREADNOUGHT WAVE ${wave}!`, '#f43f5e');
    }

    function maybeDropPowerup(x, y) {
        if (Math.random() > 0.22) return;
        const pool = [
            { type: 'SPREAD', color: '#38bdf8', label: '3X' },
            { type: 'RAPID', color: '#f97316', label: '⚡' },
            { type: 'SHIELD', color: '#a855f7', label: '🛡' },
            { type: 'EMP', color: '#fde047', label: '★' },
            { type: 'REPAIR', color: '#22c55e', label: '+' }
        ];
        const pick = pool[Math.floor(Math.random() * pool.length)];
        powerups.push({ x, y, vy: 1.8, r: 13, pulse: 0, ...pick });
    }

    function triggerEMP() {
        if (player.bombs <= 0 || isGameOver || utils.paused) return;
        player.bombs--;
        shake = 14;
        utils.sfx.play('explosion');
        spawnParticles(player.x, player.y, '#38bdf8', 35, 7);
        enemyBullets = [];
        for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            e.hp -= 8;
            e.flash = 10;
            spawnParticles(e.x, e.y, '#fde047', 10, 4);
            if (e.hp <= 0) {
                score += e.kind === 'boss' ? 400 : 45;
                enemies.splice(i, 1);
            }
        }
        addText(player.x, player.y - 30, 'EMP SHOCKWAVE!', '#38bdf8');
    }

    function damagePlayer() {
        if (player.invulnTimer > 0) return;
        if (player.shield) {
            player.shield = false;
            player.invulnTimer = 50;
            shake = 8;
            utils.sfx.play('block');
            spawnParticles(player.x, player.y, '#a855f7', 22, 5);
            addText(player.x, player.y - 25, 'SHIELD BROKEN!', '#a855f7');
            return;
        }
        player.hp--;
        player.invulnTimer = 75;
        shake = 14;
        utils.sfx.play('hurt');
        spawnParticles(player.x, player.y, '#f43f5e', 22, 5);
        if (player.hp <= 0) {
            isGameOver = true;
            deathDelay = 25;
            utils.sfx.play('explosion');
            spawnParticles(player.x, player.y, '#f97316', 40, 7);
            newRecord = utils.highScore.set('shooter', score);
        }
    }

    const onKeyDown = (e) => {
        keys[e.key] = true; keys[e.code] = true;
        if (isGameOver) {
            if (deathDelay <= 0 && (e.code === 'Space' || e.key === 'r' || e.key === 'R' || e.key === 'Enter')) {
                resetGame();
            }
            return;
        }
        if (e.key === 'f' || e.key === 'F') {
            autoFire = !autoFire;
            addText(player.x, player.y - 24, autoFire ? 'AUTO-FIRE ON' : 'AUTO-FIRE OFF', '#94a3b8');
        } else if (e.key === 'e' || e.key === 'E' || e.key === 'Shift') {
            triggerEMP();
        } else if (e.key === 'r' || e.key === 'R') {
            resetGame();
        }
    };
    const onKeyUp = (e) => { keys[e.key] = false; keys[e.code] = false; };
    const onMouseMove = (e) => {
        if (isGameOver || utils.paused) return;
        const rect = canvas.getBoundingClientRect();
        const mx = (e.clientX - rect.left) * (W / rect.width);
        const my = (e.clientY - rect.top) * (H / rect.height);
        player.vx = (mx - player.x) * 0.25;
        player.x = Math.max(28, Math.min(W - 28, mx));
        player.y = Math.max(120, Math.min(H - 34, my));
    };
    const onMouseDown = () => {
        mouseDown = true;
        if (isGameOver && deathDelay <= 0) resetGame();
    };
    const onMouseUp = () => { mouseDown = false; };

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

        // Stars always drift smoothly
        for (const s of stars) {
            s.y += s.spd;
            if (s.y > H) { s.y = -4; s.x = Math.random() * W; }
        }

        if (utils.paused || isGameOver) return;

        if (shake > 0) shake *= 0.85;
        if (shake < 0.2) shake = 0;

        if (player.invulnTimer > 0) player.invulnTimer--;
        if (player.spreadTimer > 0) player.spreadTimer--;
        if (player.rapidTimer > 0) player.rapidTimer--;
        if (player.fireCooldown > 0) player.fireCooldown--;

        // Keyboard piloting
        let moveX = 0, moveY = 0;
        if (keys['ArrowLeft'] || keys['a'] || keys['A']) moveX -= 1;
        if (keys['ArrowRight'] || keys['d'] || keys['D']) moveX += 1;
        if (keys['ArrowUp'] || keys['w'] || keys['W']) moveY -= 1;
        if (keys['ArrowDown'] || keys['s'] || keys['S']) moveY += 1;
        if (moveX !== 0 || moveY !== 0) {
            player.vx = moveX * 6.0;
            player.x = Math.max(28, Math.min(W - 28, player.x + moveX * 6.0));
            player.y = Math.max(100, Math.min(H - 34, player.y + moveY * 5.2));
        } else {
            player.vx *= 0.8;
        }
        player.tilt = Math.max(-0.32, Math.min(0.32, player.vx * 0.045));

        // Firing
        const firing = keys['Space'] || keys[' '] || mouseDown || autoFire;
        if (firing && player.fireCooldown <= 0) {
            player.fireCooldown = player.rapidTimer > 0 ? 6 : 11;
            utils.sfx.play('slash');
            bullets.push({ x: player.x - 10, y: player.y - 16, vx: 0, vy: -11.5, dmg: 1 });
            bullets.push({ x: player.x + 10, y: player.y - 16, vx: 0, vy: -11.5, dmg: 1 });
            if (player.spreadTimer > 0) {
                bullets.push({ x: player.x - 14, y: player.y - 10, vx: -2.4, vy: -10.8, dmg: 1 });
                bullets.push({ x: player.x + 14, y: player.y - 10, vx: 2.4, vy: -10.8, dmg: 1 });
            }
        }

        // Wave & Spawner
        if (waveRemaining > 0) {
            spawnTimer--;
            if (spawnTimer <= 0) {
                spawnEnemy();
                waveRemaining--;
                spawnTimer = Math.max(20, 56 - wave * 3.5);
            }
        } else if (enemies.length === 0) {
            wave++;
            score += 100;
            utils.sfx.play('score');
            if (wave % 4 === 0) {
                waveRemaining = 4;
                spawnBoss();
            } else {
                waveRemaining = 7 + wave * 3;
                addText(W / 2, H / 2 - 40, `WAVE ${wave}`, '#38bdf8');
            }
        }

        // Player bullets
        for (let i = bullets.length - 1; i >= 0; i--) {
            const b = bullets[i];
            b.x += b.vx; b.y += b.vy;
            if (b.y < -20 || b.x < -20 || b.x > W + 20) {
                bullets.splice(i, 1);
                continue;
            }
            for (let j = enemies.length - 1; j >= 0; j--) {
                const e = enemies[j];
                if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + 5) {
                    e.hp -= b.dmg;
                    e.flash = 4;
                    bullets.splice(i, 1);
                    spawnParticles(b.x, b.y, '#7dd3fc', 4, 2.5);
                    if (e.hp <= 0) {
                        const pts = e.kind === 'boss' ? 500 : (e.kind === 'cruiser' ? 80 : 25);
                        score += pts;
                        shake = e.kind === 'boss' ? 16 : 5;
                        utils.sfx.play(e.kind === 'boss' ? 'explosion' : 'hit');
                        spawnParticles(e.x, e.y, e.kind === 'asteroid' ? '#a8a29e' : '#f97316', e.kind === 'boss' ? 40 : 16, 4.5);
                        addText(e.x, e.y, `+${pts}`, '#fde047');
                        maybeDropPowerup(e.x, e.y);
                        enemies.splice(j, 1);
                    }
                    break;
                }
            }
        }

        // Enemy bullets
        for (let i = enemyBullets.length - 1; i >= 0; i--) {
            const eb = enemyBullets[i];
            eb.x += eb.vx; eb.y += eb.vy;
            if (eb.y > H + 20 || eb.x < -20 || eb.x > W + 20) {
                enemyBullets.splice(i, 1);
                continue;
            }
            if (Math.hypot(eb.x - player.x, eb.y - player.y) < 18) {
                enemyBullets.splice(i, 1);
                damagePlayer();
            }
        }

        // Enemies update
        for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (e.flash > 0) e.flash--;

            if (e.kind === 'asteroid') {
                e.x += e.vx; e.y += e.vy; e.rot += e.rotSpd;
            } else if (e.kind === 'drone') {
                e.phase += 0.05;
                e.x += Math.sin(e.phase) * 2.2;
                e.y += e.vy;
                e.shootTimer--;
                if (e.shootTimer <= 0 && e.y > 20 && e.y < H - 140) {
                    e.shootTimer = 85;
                    const ang = Math.atan2(player.y - e.y, player.x - e.x);
                    enemyBullets.push({ x: e.x, y: e.y + 12, vx: Math.cos(ang) * 4.2, vy: Math.sin(ang) * 4.2 });
                }
            } else if (e.kind === 'cruiser') {
                e.x += e.vx;
                if (e.x < 45 || e.x > W - 45) e.vx *= -1;
                e.y += e.vy;
                e.shootTimer--;
                if (e.shootTimer <= 0 && e.y > 25 && e.y < H - 160) {
                    e.shootTimer = 65;
                    enemyBullets.push({ x: e.x - 10, y: e.y + 18, vx: -0.9, vy: 4.5 });
                    enemyBullets.push({ x: e.x + 10, y: e.y + 18, vx: 0.9, vy: 4.5 });
                }
            } else if (e.kind === 'boss') {
                if (e.y < 95) e.y += e.vy;
                else {
                    e.x += e.vx;
                    if (e.x < 85 || e.x > W - 85) e.vx *= -1;
                }
                e.shootTimer--;
                if (e.shootTimer <= 0) {
                    e.shootTimer = 42;
                    for (let k = -2; k <= 2; k++) {
                        enemyBullets.push({ x: e.x + k * 14, y: e.y + 32, vx: k * 1.1, vy: 4.6 });
                    }
                }
            }

            if (Math.hypot(e.x - player.x, e.y - player.y) < e.r + 16) {
                damagePlayer();
                if (e.kind !== 'boss') {
                    spawnParticles(e.x, e.y, '#f97316', 14, 4);
                    enemies.splice(i, 1);
                    continue;
                }
            }

            if (e.y > H + 60) enemies.splice(i, 1);
        }

        // Powerups
        for (let i = powerups.length - 1; i >= 0; i--) {
            const p = powerups[i];
            p.y += p.vy; p.pulse += 0.12;
            if (Math.hypot(p.x - player.x, p.y - player.y) < p.r + 22) {
                utils.sfx.play('powerup');
                spawnParticles(p.x, p.y, p.color, 14, 3.5);
                if (p.type === 'SPREAD') { player.spreadTimer = 540; addText(p.x, p.y, 'TRIPLE CANNON!', p.color); }
                else if (p.type === 'RAPID') { player.rapidTimer = 480; addText(p.x, p.y, 'OVERDRIVE!', p.color); }
                else if (p.type === 'SHIELD') { player.shield = true; addText(p.x, p.y, 'DEFLECTOR ON!', p.color); }
                else if (p.type === 'EMP') { player.bombs++; addText(p.x, p.y, '+1 EMP BOMB!', p.color); }
                else if (p.type === 'REPAIR') {
                    if (player.hp < player.maxHp) { player.hp++; addText(p.x, p.y, 'HULL REPAIRED!', p.color); }
                    else { score += 100; addText(p.x, p.y, '+100!', '#fde047'); }
                }
                powerups.splice(i, 1);
                continue;
            }
            if (p.y > H + 30) powerups.splice(i, 1);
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

    function drawFighterShip() {
        if (isGameOver) return;
        if (player.invulnTimer > 0 && Math.floor(player.invulnTimer / 4) % 2 === 1) return;

        ctx.save();
        ctx.translate(player.x, player.y);
        ctx.rotate(player.tilt);

        if (player.shield) {
            ctx.strokeStyle = 'rgba(168, 85, 247, 0.8)';
            ctx.fillStyle = 'rgba(168, 85, 247, 0.12)';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }

        // Afterburner exhaust plumes
        const flameLen = 12 + Math.sin(frameCount * 0.7) * 5;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.moveTo(-10, 18); ctx.lineTo(-6, 18 + flameLen); ctx.lineTo(-2, 18);
        ctx.moveTo(2, 18); ctx.lineTo(6, 18 + flameLen); ctx.lineTo(10, 18);
        ctx.fill();

        // Swept metallic wings
        const wingGrad = ctx.createLinearGradient(-24, 0, 24, 0);
        wingGrad.addColorStop(0, '#1e3a8a');
        wingGrad.addColorStop(0.5, '#cbd5e1');
        wingGrad.addColorStop(1, '#1e3a8a');
        ctx.fillStyle = wingGrad;
        ctx.beginPath();
        ctx.moveTo(0, -24);
        ctx.lineTo(24, 16);
        ctx.lineTo(12, 18);
        ctx.lineTo(0, 10);
        ctx.lineTo(-12, 18);
        ctx.lineTo(-24, 16);
        ctx.closePath();
        ctx.fill();

        // Central fuselage
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(0, -26);
        ctx.lineTo(7, 14);
        ctx.lineTo(-7, 14);
        ctx.closePath();
        ctx.fill();

        // Glass cockpit canopy
        ctx.fillStyle = '#0ea5e9';
        ctx.beginPath();
        ctx.ellipse(0, -4, 4, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.beginPath();
        ctx.ellipse(-1, -7, 1.4, 4, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }

    function drawEnemy(e) {
        ctx.save();
        ctx.translate(e.x, e.y);

        if (e.kind === 'asteroid') {
            ctx.rotate(e.rot);
            const ag = ctx.createRadialGradient(-e.r * 0.3, -e.r * 0.3, 2, 0, 0, e.r);
            ag.addColorStop(0, e.flash > 0 ? '#fff' : '#a8a29e');
            ag.addColorStop(1, e.flash > 0 ? '#cbd5e1' : '#44403c');
            ctx.fillStyle = ag;
            ctx.beginPath();
            e.pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#292524';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            // Crater details
            ctx.fillStyle = 'rgba(0,0,0,0.28)';
            ctx.beginPath(); ctx.arc(-e.r * 0.25, -e.r * 0.15, e.r * 0.22, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(e.r * 0.28, e.r * 0.2, e.r * 0.15, 0, Math.PI * 2); ctx.fill();
        } else if (e.kind === 'drone') {
            ctx.fillStyle = e.flash > 0 ? '#fff' : '#be123c';
            ctx.beginPath();
            ctx.moveTo(0, 18); ctx.lineTo(18, -12); ctx.lineTo(0, -6); ctx.lineTo(-18, -12);
            ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#fde047';
            ctx.beginPath(); ctx.arc(0, 2, 4, 0, Math.PI * 2); ctx.fill();
        } else if (e.kind === 'cruiser') {
            ctx.fillStyle = e.flash > 0 ? '#fff' : '#475569';
            ctx.beginPath(); ctx.roundRect(-26, -18, 52, 36, 8); ctx.fill();
            ctx.fillStyle = '#f97316';
            ctx.fillRect(-16, -6, 32, 8);
            // Mini HP bar
            ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(-20, -26, 40, 4);
            ctx.fillStyle = '#f43f5e'; ctx.fillRect(-20, -26, (e.hp / e.maxHp) * 40, 4);
        } else if (e.kind === 'boss') {
            ctx.fillStyle = e.flash > 0 ? '#fff' : '#334155';
            ctx.beginPath();
            ctx.moveTo(0, 46); ctx.lineTo(54, 8); ctx.lineTo(44, -36); ctx.lineTo(-44, -36); ctx.lineTo(-54, 8);
            ctx.closePath(); ctx.fill();
            ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 2.5; ctx.stroke();
            ctx.fillStyle = '#f43f5e';
            ctx.beginPath(); ctx.arc(0, 6, 12, 0, Math.PI * 2); ctx.fill();
            // Boss HP bar
            ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(-50, -52, 100, 7);
            ctx.fillStyle = '#f43f5e'; ctx.fillRect(-50, -52, (e.hp / e.maxHp) * 100, 7);
        }

        ctx.restore();
    }

    function draw() {
        ctx.save();
        if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

        // Deep Space Gradient
        const bg = ctx.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, '#020617');
        bg.addColorStop(1, '#090d1f');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        for (const n of nebulae) {
            const ng = ctx.createRadialGradient(n.x, n.y, 10, n.x, n.y, n.r);
            ng.addColorStop(0, n.color);
            ng.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = ng;
            ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2); ctx.fill();
        }

        for (const s of stars) {
            ctx.fillStyle = `rgba(248, 250, 252, ${s.alpha})`;
            ctx.fillRect(s.x, s.y, s.r, s.r);
        }

        // Powerups
        for (const p of powerups) {
            const sc = 1 + Math.sin(p.pulse) * 0.1;
            ctx.save();
            ctx.translate(p.x, p.y); ctx.scale(sc, sc);
            ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
            ctx.strokeStyle = p.color; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(0, 0, p.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.font = 'bold 11px Inter, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(p.label, 0, 1);
            ctx.restore();
        }

        // Bullets
        for (const b of bullets) {
            ctx.save();
            ctx.shadowBlur = 10; ctx.shadowColor = '#38bdf8';
            ctx.fillStyle = '#e0f2fe';
            ctx.fillRect(b.x - 2, b.y - 8, 4, 14);
            ctx.restore();
        }
        for (const eb of enemyBullets) {
            ctx.save();
            ctx.shadowBlur = 10; ctx.shadowColor = '#f43f5e';
            ctx.fillStyle = '#fda4af';
            ctx.beginPath(); ctx.arc(eb.x, eb.y, 4.5, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }

        for (const e of enemies) drawEnemy(e);
        drawFighterShip();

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
        ctx.fillStyle = 'rgba(2, 6, 23, 0.8)';
        ctx.fillRect(0, 0, W, 38);
        ctx.textAlign = 'left';
        ctx.font = 'bold 14px Inter, sans-serif';
        ctx.fillStyle = '#38bdf8';
        ctx.fillText(`WAVE ${wave}`, 14, 24);
        ctx.fillStyle = '#fff';
        ctx.fillText(`SCORE: ${score}`, 105, 24);
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`BEST: ${utils.highScore.get('shooter')}`, 230, 24);

        ctx.fillStyle = '#fde047';
        ctx.fillText(`EMP [E]: ${player.bombs}`, 355, 24);
        ctx.fillStyle = autoFire ? '#4ade80' : '#94a3b8';
        ctx.fillText(`[F] Auto: ${autoFire ? 'ON' : 'OFF'}`, 468, 24);

        // Hull HP Bars
        ctx.textAlign = 'right';
        ctx.fillStyle = '#cbd5e1';
        ctx.font = 'bold 12px Inter, sans-serif';
        ctx.fillText('HULL', W - 125, 23);
        for (let i = 0; i < player.maxHp; i++) {
            ctx.fillStyle = i < player.hp ? '#38bdf8' : 'rgba(255,255,255,0.12)';
            ctx.fillRect(W - 115 + i * 26, 13, 21, 12);
        }

        if (isGameOver) {
            ctx.fillStyle = 'rgba(2, 6, 23, 0.86)';
            ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#f43f5e';
            ctx.font = '900 42px Outfit, sans-serif';
            ctx.fillText('SHIP DESTROYED', W / 2, H / 2 - 42);
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText(`Wave Reached: ${wave}   |   Final Score: ${score}`, W / 2, H / 2 + 2);
            if (newRecord) {
                ctx.fillStyle = '#fde047';
                ctx.font = 'bold 16px Inter, sans-serif';
                ctx.fillText('🏆 NEW HIGH SCORE!', W / 2, H / 2 + 36);
            }
            ctx.fillStyle = '#94a3b8';
            ctx.font = 'bold 15px Inter, sans-serif';
            ctx.fillText('Press SPACE / R or Click to Launch Again', W / 2, H / 2 + 78);
        }

        if (utils.paused && !isGameOver) {
            ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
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
