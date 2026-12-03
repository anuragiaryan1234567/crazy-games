window.initSniperGame = () => {
    const canvas = document.getElementById('sniperCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const utils = window.gameUtils;

    const W = canvas.width; // 800
    const H = canvas.height; // 480
    const HUD_H = 42;

    let targets, holes, particles, floatingTexts;
    let score, streak, timeLeft, ammo, maxAmmo, reloadTimer, recoil, shake, isGameOver, newRecord, deathDelay, lastSec;
    const mouse = { x: W / 2, y: H / 2 };

    function resetGame() {
        targets = [];
        holes = [];
        particles = [];
        floatingTexts = [];
        score = 0;
        streak = 0;
        timeLeft = 45;
        ammo = 8;
        maxAmmo = 8;
        reloadTimer = 0;
        recoil = 0;
        shake = 0;
        isGameOver = false;
        newRecord = false;
        deathDelay = 0;
        lastSec = performance.now();
        for (let i = 0; i < 4; i++) spawnTarget();
    }

    function spawnParticles(x, y, color, count = 10) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = 1 + Math.random() * 4;
            particles.push({
                x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                life: 1, decay: 0.03 + Math.random() * 0.03, size: 2 + Math.random() * 2.5, color
            });
        }
    }

    function addText(x, y, text, color = '#fff') {
        floatingTexts.push({ x, y, text, color, life: 1 });
    }

    function spawnTarget() {
        const roll = Math.random();
        let kind = 'standard', r = 28, speed = (Math.random() - 0.5) * 3.2;
        if (roll > 0.84) { kind = 'decoy'; r = 26; speed = (Math.random() - 0.5) * 2.4; }
        else if (roll > 0.68) { kind = 'gold'; r = 22; speed = (Math.random() > 0.5 ? 1 : -1) * (2.6 + Math.random() * 1.8); }

        const laneY = 120 + Math.floor(Math.random() * 3) * 105 + (Math.random() * 20 - 10);
        targets.push({
            kind,
            x: 70 + Math.random() * (W - 140),
            y: laneY,
            r,
            vx: speed,
            ttl: 170 + Math.floor(Math.random() * 90)
        });
    }

    function reload() {
        if (reloadTimer > 0 || ammo === maxAmmo) return;
        reloadTimer = 42;
        utils.sfx.play('block');
        addText(mouse.x, mouse.y - 20, 'RELOADING...', '#fde047');
    }

    const onMouseMove = (e) => {
        const rect = canvas.getBoundingClientRect();
        mouse.x = (e.clientX - rect.left) * (W / rect.width);
        mouse.y = (e.clientY - rect.top) * (H / rect.height);
    };

    const onMouseDown = (e) => {
        if (utils.paused) return;
        if (isGameOver) {
            if (deathDelay <= 0) resetGame();
            return;
        }
        if (reloadTimer > 0) return;
        if (ammo <= 0) { reload(); return; }

        ammo--;
        recoil = 10;
        shake = 4;
        utils.sfx.play('heavy');

        let hitAny = false;
        for (let i = targets.length - 1; i >= 0; i--) {
            const t = targets[i];
            const dist = Math.hypot(mouse.x - t.x, mouse.y - t.y);
            if (dist <= t.r) {
                hitAny = true;
                if (t.kind === 'decoy') {
                    streak = 0;
                    score = Math.max(0, score - 50);
                    utils.sfx.play('hurt');
                    spawnParticles(mouse.x, mouse.y, '#ef4444', 14);
                    addText(t.x, t.y, 'DECOY! -50', '#ef4444');
                } else {
                    streak++;
                    const mult = Math.min(4, 1 + Math.floor(streak / 4));
                    const bullseye = dist <= t.r * 0.36;
                    const base = t.kind === 'gold' ? 60 : (bullseye ? 40 : 20);
                    const pts = base * mult;
                    score += pts;
                    if (t.kind === 'gold') timeLeft = Math.min(60, timeLeft + 3);
                    utils.sfx.play(bullseye ? 'coin' : 'hit');
                    spawnParticles(mouse.x, mouse.y, bullseye ? '#fde047' : '#38bdf8', 14);
                    addText(t.x, t.y - 10, bullseye ? `BULLSEYE +${pts}` : `+${pts}`, bullseye ? '#fde047' : '#fff');
                }
                targets.splice(i, 1);
                spawnTarget();
                break;
            }
        }

        if (!hitAny) {
            streak = 0;
            holes.push({ x: mouse.x, y: mouse.y });
            if (holes.length > 25) holes.shift();
            spawnParticles(mouse.x, mouse.y, '#94a3b8', 5);
        }

        if (ammo === 0) reload();
    };

    const onKeyDown = (e) => {
        if (isGameOver && deathDelay <= 0 && (e.code === 'Space' || e.key === 'r' || e.key === 'R' || e.key === 'Enter')) resetGame();
        else if (!isGameOver && (e.key === 'r' || e.key === 'R')) reload();
    };

    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    utils.registerCleanup(() => {
        canvas.removeEventListener('mousemove', onMouseMove);
        canvas.removeEventListener('mousedown', onMouseDown);
        document.removeEventListener('keydown', onKeyDown);
    });

    function update() {
        if (deathDelay > 0) deathDelay--;
        if (utils.paused || isGameOver) return;

        if (shake > 0) shake *= 0.8;
        if (recoil > 0) recoil *= 0.78;
        if (reloadTimer > 0) {
            reloadTimer--;
            if (reloadTimer === 0) ammo = maxAmmo;
        }

        const now = performance.now();
        if (now - lastSec >= 1000) {
            lastSec += 1000;
            timeLeft--;
            if (timeLeft <= 0) {
                timeLeft = 0;
                isGameOver = true;
                deathDelay = 25;
                utils.sfx.play('win');
                newRecord = utils.highScore.set('sniper', score);
                return;
            }
        }

        for (let i = targets.length - 1; i >= 0; i--) {
            const t = targets[i];
            t.x += t.vx;
            if (t.x < t.r + 30 || t.x > W - t.r - 30) t.vx *= -1;
            t.ttl--;
            if (t.ttl <= 0) {
                targets.splice(i, 1);
                spawnTarget();
            }
        }
        while (targets.length < 4) spawnTarget();

        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.x += p.vx; p.y += p.vy; p.life -= p.decay;
            if (p.life <= 0) particles.splice(i, 1);
        }
        for (let i = floatingTexts.length - 1; i >= 0; i--) {
            const f = floatingTexts[i];
            f.y -= 0.7; f.life -= 0.022;
            if (f.life <= 0) floatingTexts.splice(i, 1);
        }
    }

    function drawTarget(t) {
        ctx.save();
        // Stand pole
        ctx.fillStyle = '#475569';
        ctx.fillRect(t.x - 3, t.y, 6, 46);

        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath(); ctx.arc(t.x + 3, t.y + 4, t.r, 0, Math.PI * 2); ctx.fill();

        if (t.kind === 'decoy') {
            ctx.fillStyle = '#16a34a';
            ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
            ctx.fillStyle = '#fff'; ctx.font = 'bold 11px Inter, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText('SAFE', t.x, t.y);
        } else {
            const outer = t.kind === 'gold' ? '#f59e0b' : '#dc2626';
            const mid = '#f8fafc';
            ctx.fillStyle = outer;
            ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = mid;
            ctx.beginPath(); ctx.arc(t.x, t.y, t.r * 0.68, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = outer;
            ctx.beginPath(); ctx.arc(t.x, t.y, t.r * 0.36, 0, Math.PI * 2); ctx.fill();
            if (t.kind === 'gold') {
                ctx.fillStyle = '#fff'; ctx.font = 'bold 9px Inter, sans-serif';
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('+3s', t.x, t.y);
            }
        }
        ctx.restore();
    }

    function draw() {
        ctx.save();
        if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

        // Tactical Firing Range Concrete Wall & Lanes
        const bg = ctx.createLinearGradient(0, HUD_H, 0, H);
        bg.addColorStop(0, '#1e293b');
        bg.addColorStop(0.75, '#0f172a');
        bg.addColorStop(1, '#334155');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        // Range distance rails
        ctx.fillStyle = '#090d16';
        for (const ly of [162, 267, 372]) ctx.fillRect(0, ly, W, 6);

        // Bullet holes on concrete
        for (const h of holes) {
            ctx.fillStyle = '#020617';
            ctx.beginPath(); ctx.arc(h.x, h.y, 3, 0, Math.PI * 2); ctx.fill();
        }

        for (const t of targets) drawTarget(t);

        for (const pt of particles) {
            ctx.globalAlpha = Math.max(0, pt.life);
            ctx.fillStyle = pt.color;
            ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
        }
        ctx.globalAlpha = 1;
        for (const ft of floatingTexts) {
            ctx.globalAlpha = Math.max(0, ft.life);
            ctx.fillStyle = ft.color; ctx.font = 'bold 13px Inter, sans-serif'; ctx.textAlign = 'center';
            ctx.fillText(ft.text, ft.x, ft.y);
        }
        ctx.globalAlpha = 1;

        // Crosshair Scope Reticle
        if (!isGameOver && !utils.paused) {
            const cx = mouse.x, cy = mouse.y - recoil;
            ctx.strokeStyle = 'rgba(248, 250, 252, 0.88)';
            ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(cx - 26, cy); ctx.lineTo(cx - 7, cy);
            ctx.moveTo(cx + 7, cy); ctx.lineTo(cx + 26, cy);
            ctx.moveTo(cx, cy - 26); ctx.lineTo(cx, cy - 7);
            ctx.moveTo(cx, cy + 7); ctx.lineTo(cx, cy + 26);
            ctx.stroke();
            ctx.fillStyle = '#ef4444';
            ctx.beginPath(); ctx.arc(cx, cy, 2.2, 0, Math.PI * 2); ctx.fill();
        }

        // HUD
        ctx.fillStyle = '#090d16'; ctx.fillRect(0, 0, W, HUD_H);
        ctx.textAlign = 'left'; ctx.font = 'bold 14px Inter, sans-serif';
        ctx.fillStyle = timeLeft <= 10 ? '#ef4444' : '#38bdf8';
        ctx.fillText(`TIME: ${timeLeft}s`, 14, 26);
        ctx.fillStyle = '#fff'; ctx.fillText(`SCORE: ${score}`, 115, 26);
        ctx.fillStyle = '#94a3b8'; ctx.fillText(`BEST: ${utils.highScore.get('sniper')}`, 235, 26);
        ctx.fillStyle = '#fde047'; ctx.fillText(`STREAK: ${streak}`, 355, 26);

        ctx.textAlign = 'right';
        ctx.fillStyle = reloadTimer > 0 ? '#f97316' : '#e2e8f0';
        ctx.fillText(reloadTimer > 0 ? 'RELOADING...' : `AMMO [R]: ${ammo}/${maxAmmo}`, W - 14, 26);

        if (isGameOver) {
            ctx.fillStyle = 'rgba(9, 13, 22, 0.86)'; ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#38bdf8'; ctx.font = '900 42px Outfit, sans-serif';
            ctx.fillText('RANGE COMPLETE!', W / 2, H / 2 - 42);
            ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText(`Final Score: ${score}`, W / 2, H / 2 + 2);
            if (newRecord) {
                ctx.fillStyle = '#fde047'; ctx.font = 'bold 16px Inter, sans-serif';
                ctx.fillText('🏆 NEW HIGH SCORE!', W / 2, H / 2 + 36);
            }
            ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 15px Inter, sans-serif';
            ctx.fillText('Press SPACE / R or Click to Shoot Again', W / 2, H / 2 + 78);
        }
        if (utils.paused && !isGameOver) {
            ctx.fillStyle = 'rgba(9, 13, 22, 0.72)'; ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '900 36px Outfit, sans-serif';
            ctx.fillText('PAUSED', W / 2, H / 2);
        }
        ctx.restore();
    }

    resetGame();
    function loop() { update(); draw(); window.currentGameLoop = requestAnimationFrame(loop); }
    loop();
};
