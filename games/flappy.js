window.initFlappyGame = () => {
    const canvas = document.getElementById('flappyCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const utils = window.gameUtils;

    const W = canvas.width; // 800
    const H = canvas.height; // 460

    let jet, pillars, rings, particles, clouds, floatingTexts;
    let score, started, isGameOver, newRecord, deathDelay, shake, frameCount, mountainOff;

    function resetGame() {
        jet = { x: 180, y: H / 2 - 20, vy: 0, pitch: 0 };
        pillars = [];
        rings = [];
        particles = [];
        floatingTexts = [];
        clouds = [];
        for (let i = 0; i < 6; i++) {
            clouds.push({ x: Math.random() * W, y: 40 + Math.random() * 140, w: 80 + Math.random() * 70, spd: 0.4 + Math.random() * 0.5 });
        }
        score = 0; started = false; isGameOver = false; newRecord = false;
        deathDelay = 0; shake = 0; frameCount = 0; mountainOff = 0;
    }

    function spawnParticles(x, y, color, count = 12, speed = 3.5) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = 1 + Math.random() * speed;
            particles.push({
                x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                life: 1, decay: 0.03 + Math.random() * 0.025, size: 2 + Math.random() * 3, color
            });
        }
    }

    function addText(x, y, text, color = '#fff') {
        floatingTexts.push({ x, y, text, color, life: 1 });
    }

    function thrust() {
        if (utils.paused) return;
        if (isGameOver) {
            if (deathDelay <= 0) resetGame();
            return;
        }
        if (!started) started = true;
        jet.vy = -7.6;
        utils.sfx.play('dash');
        spawnParticles(jet.x - 18, jet.y + 3, '#fb923c', 5, 2);
    }

    function spawnPillar() {
        const gap = Math.max(122, 165 - Math.floor(score / 150) * 4);
        const topH = 55 + Math.random() * (H - gap - 130);
        pillars.push({ x: W + 30, w: 62, topH, gap, passed: false });
        if (Math.random() < 0.55) {
            rings.push({ x: W + 61, y: topH + gap / 2, r: 16, collected: false });
        }
    }

    const onKeyDown = (e) => {
        if (e.code === 'Space' || e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') thrust();
        else if ((e.key === 'r' || e.key === 'R') && (isGameOver ? deathDelay <= 0 : true)) resetGame();
    };
    const onMouseDown = () => thrust();

    document.addEventListener('keydown', onKeyDown);
    canvas.addEventListener('mousedown', onMouseDown);
    utils.registerCleanup(() => {
        document.removeEventListener('keydown', onKeyDown);
        canvas.removeEventListener('mousedown', onMouseDown);
    });

    function crash() {
        isGameOver = true;
        deathDelay = 25;
        shake = 16;
        utils.sfx.play('explosion');
        spawnParticles(jet.x, jet.y, '#f97316', 32, 6);
        newRecord = utils.highScore.set('flappy', score);
    }

    function update() {
        frameCount++;
        if (deathDelay > 0) deathDelay--;
        if (utils.paused || isGameOver) return;

        if (shake > 0) shake *= 0.85;
        if (shake < 0.2) shake = 0;

        for (const c of clouds) {
            c.x -= c.spd;
            if (c.x + c.w < -40) c.x = W + 40;
        }

        if (!started) {
            jet.y = H / 2 - 20 + Math.sin(frameCount * 0.08) * 8;
            return;
        }

        const speed = 3.8 + Math.min(2.4, score / 450);
        mountainOff = (mountainOff + speed * 0.3) % 200;

        jet.vy += 0.36;
        jet.y += jet.vy;
        jet.pitch = Math.max(-0.45, Math.min(0.65, jet.vy * 0.06));

        // Exhaust trail
        if (frameCount % 2 === 0) {
            particles.push({
                x: jet.x - 22, y: jet.y + 2,
                vx: -speed * 0.8, vy: (Math.random() - 0.5) * 0.6,
                life: 0.65, decay: 0.04, size: 3.5, color: 'rgba(226,232,240,0.6)'
            });
        }

        if (jet.y < 14 || jet.y > H - 22) { crash(); return; }

        if (pillars.length === 0 || pillars[pillars.length - 1].x < W - 260) {
            spawnPillar();
        }

        for (let i = pillars.length - 1; i >= 0; i--) {
            const p = pillars[i];
            p.x -= speed;

            if (!p.passed && p.x + p.w < jet.x) {
                p.passed = true;
                score += 25;
                utils.sfx.play('score');
            }

            // Collision with jet bounding circle
            if (jet.x + 16 > p.x && jet.x - 16 < p.x + p.w) {
                if (jet.y - 10 < p.topH || jet.y + 10 > p.topH + p.gap) {
                    crash();
                    return;
                }
            }
            if (p.x + p.w < -40) pillars.splice(i, 1);
        }

        for (let i = rings.length - 1; i >= 0; i--) {
            const r = rings[i];
            r.x -= speed;
            if (!r.collected && Math.hypot(r.x - jet.x, r.y - jet.y) < r.r + 16) {
                r.collected = true;
                score += 50;
                utils.sfx.play('coin');
                spawnParticles(r.x, r.y, '#fde047', 14, 3);
                addText(r.x, r.y - 12, '+50 RING!', '#fde047');
                rings.splice(i, 1);
                continue;
            }
            if (r.x < -30) rings.splice(i, 1);
        }

        for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.x += pt.vx; pt.y += pt.vy; pt.life -= pt.decay;
            if (pt.life <= 0) particles.splice(i, 1);
        }
        for (let i = floatingTexts.length - 1; i >= 0; i--) {
            const ft = floatingTexts[i];
            ft.y -= 0.7; ft.life -= 0.024;
            if (ft.life <= 0) floatingTexts.splice(i, 1);
        }
    }

    function drawJet() {
        if (isGameOver) return;
        ctx.save();
        ctx.translate(jet.x, jet.y);
        ctx.rotate(jet.pitch);

        // Thruster flame
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.moveTo(-20, -3); ctx.lineTo(-32 - Math.random() * 8, 1); ctx.lineTo(-20, 5);
        ctx.closePath(); ctx.fill();

        // Fuselage
        const fg = ctx.createLinearGradient(0, -10, 0, 10);
        fg.addColorStop(0, '#f1f5f9'); fg.addColorStop(1, '#475569');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(24, 2); ctx.lineTo(-16, -7); ctx.lineTo(-22, -13);
        ctx.lineTo(-18, 0); ctx.lineTo(-22, 8); ctx.lineTo(24, 2);
        ctx.closePath(); ctx.fill();

        // Wing & Cockpit
        ctx.fillStyle = '#0284c7';
        ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(-12, 12); ctx.lineTo(-16, 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath(); ctx.ellipse(7, -3, 7, 3.2, 0.15, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
    }

    function draw() {
        ctx.save();
        if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

        // Dusk Sunset Sky
        const sky = ctx.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, '#0f172a');
        sky.addColorStop(0.55, '#312e81');
        sky.addColorStop(0.85, '#be185d');
        sky.addColorStop(1, '#f97316');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, W, H);

        // Setting Sun
        ctx.fillStyle = 'rgba(253, 224, 71, 0.35)';
        ctx.beginPath(); ctx.arc(W * 0.72, H * 0.72, 68, 0, Math.PI * 2); ctx.fill();

        // Clouds
        ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
        for (const c of clouds) {
            ctx.beginPath(); ctx.roundRect(c.x, c.y, c.w, 18, 9); ctx.fill();
        }

        // Parallax Mountain Silhouette
        ctx.fillStyle = '#1e1b4b';
        ctx.beginPath(); ctx.moveTo(0, H);
        for (let x = -200; x <= W + 200; x += 100) {
            const mx = x - mountainOff;
            const mh = (Math.abs(Math.floor(x / 100)) % 2 === 0) ? 95 : 55;
            ctx.lineTo(mx, H - mh);
        }
        ctx.lineTo(W, H); ctx.closePath(); ctx.fill();

        // Steel Bridge Pillars
        for (const p of pillars) {
            const pg = ctx.createLinearGradient(p.x, 0, p.x + p.w, 0);
            pg.addColorStop(0, '#1e293b'); pg.addColorStop(0.5, '#64748b'); pg.addColorStop(1, '#0f172a');
            ctx.fillStyle = pg;
            ctx.fillRect(p.x, 0, p.w, p.topH);
            ctx.fillRect(p.x, p.topH + p.gap, p.w, H - (p.topH + p.gap));

            // Warning lights on pillar caps
            const blink = Math.floor(frameCount / 15) % 2 === 0;
            ctx.fillStyle = blink ? '#ef4444' : '#7f1d1d';
            ctx.beginPath();
            ctx.arc(p.x + p.w / 2, p.topH - 6, 4, 0, Math.PI * 2);
            ctx.arc(p.x + p.w / 2, p.topH + p.gap + 6, 4, 0, Math.PI * 2);
            ctx.fill();
        }

        // Gold Rings
        for (const r of rings) {
            ctx.strokeStyle = '#fde047'; ctx.lineWidth = 4;
            ctx.beginPath(); ctx.ellipse(r.x, r.y, 7, r.r, 0, 0, Math.PI * 2); ctx.stroke();
        }

        drawJet();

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

        // HUD
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.beginPath(); ctx.roundRect(14, 12, 240, 34, 8); ctx.fill();
        ctx.textAlign = 'left'; ctx.font = 'bold 15px Inter, sans-serif';
        ctx.fillStyle = '#fff'; ctx.fillText(`SCORE: ${score}`, 28, 34);
        ctx.fillStyle = '#94a3b8'; ctx.fillText(`BEST: ${utils.highScore.get('flappy')}`, 140, 34);

        if (!started && !isGameOver) {
            ctx.textAlign = 'center';
            ctx.fillStyle = '#fde047'; ctx.font = '900 28px Outfit, sans-serif';
            ctx.fillText('SKY JET: CANYON RUN', W / 2, H / 2 - 60);
            ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 16px Inter, sans-serif';
            ctx.fillText('Click or Press SPACE / W to Thrust!', W / 2, H / 2 + 45);
        }

        if (isGameOver) {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.84)'; ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#f43f5e'; ctx.font = '900 42px Outfit, sans-serif';
            ctx.fillText('JET CRASHED!', W / 2, H / 2 - 42);
            ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText(`Final Score: ${score}`, W / 2, H / 2 + 2);
            if (newRecord) {
                ctx.fillStyle = '#fde047'; ctx.font = 'bold 16px Inter, sans-serif';
                ctx.fillText('🏆 NEW HIGH SCORE!', W / 2, H / 2 + 36);
            }
            ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 15px Inter, sans-serif';
            ctx.fillText('Press SPACE / R or Click to Fly Again', W / 2, H / 2 + 78);
        }

        if (utils.paused && !isGameOver) {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.72)'; ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '900 36px Outfit, sans-serif';
            ctx.fillText('PAUSED', W / 2, H / 2);
        }
        ctx.restore();
    }

    resetGame();
    function loop() { update(); draw(); window.currentGameLoop = requestAnimationFrame(loop); }
    loop();
};
