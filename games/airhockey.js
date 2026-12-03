window.initAirhockeyGame = () => {
    const canvas = document.getElementById('airhockeyCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const utils = window.gameUtils;

    const W = canvas.width; // 800
    const H = canvas.height; // 440
    const RINK = { x: 26, y: 24, w: W - 52, h: H - 48 };
    const GOAL_H = 140;
    const GOAL_Y1 = H / 2 - GOAL_H / 2;
    const GOAL_Y2 = H / 2 + GOAL_H / 2;
    const WIN_SCORE = 7;

    let p1, ai, puck, particles, shake, serveTimer, isGameOver, winner, arcadeScore, newRecord;
    const keys = {};

    function resetPuck(dir = 1) {
        puck = { x: W / 2 + dir * 35, y: H / 2, vx: 0, vy: 0, r: 15, trail: [] };
        serveTimer = 25;
    }

    function resetGame() {
        p1 = { x: RINK.x + 80, y: H / 2, prevX: RINK.x + 80, prevY: H / 2, vx: 0, vy: 0, r: 26, score: 0 };
        ai = { x: RINK.x + RINK.w - 80, y: H / 2, prevX: RINK.x + RINK.w - 80, prevY: H / 2, vx: 0, vy: 0, r: 26, score: 0 };
        particles = [];
        shake = 0;
        isGameOver = false;
        winner = null;
        arcadeScore = 0;
        newRecord = false;
        resetPuck(1);
    }

    function spawnParticles(x, y, color, count = 12) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = 1.5 + Math.random() * 4.5;
            particles.push({
                x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                life: 1, decay: 0.03 + Math.random() * 0.03, size: 2 + Math.random() * 2.5, color
            });
        }
    }

    const onMouseMove = (e) => {
        if (utils.paused || isGameOver) return;
        const rect = canvas.getBoundingClientRect();
        const mx = (e.clientX - rect.left) * (W / rect.width);
        const my = (e.clientY - rect.top) * (H / rect.height);
        p1.x = Math.max(RINK.x + p1.r, Math.min(W / 2 - p1.r - 4, mx));
        p1.y = Math.max(RINK.y + p1.r, Math.min(RINK.y + RINK.h - p1.r, my));
    };
    const onKeyDown = (e) => {
        keys[e.key] = true;
        if (isGameOver && (e.code === 'Space' || e.key === 'r' || e.key === 'R' || e.key === 'Enter')) resetGame();
        else if (!isGameOver && (e.key === 'r' || e.key === 'R')) resetGame();
    };
    const onKeyUp = (e) => { keys[e.key] = false; };
    const onClick = () => { if (isGameOver) resetGame(); };

    canvas.addEventListener('mousemove', onMouseMove);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('click', onClick);
    utils.registerCleanup(() => {
        canvas.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('keyup', onKeyUp);
        canvas.removeEventListener('click', onClick);
    });

    function collideMallet(m) {
        const dx = puck.x - m.x;
        const dy = puck.y - m.y;
        const dist = Math.hypot(dx, dy);
        const minDist = puck.r + m.r;
        if (dist < minDist && dist > 0.001) {
            const nx = dx / dist;
            const ny = dy / dist;
            puck.x = m.x + nx * (minDist + 1);
            puck.y = m.y + ny * (minDist + 1);

            const relVx = puck.vx - m.vx;
            const relVy = puck.vy - m.vy;
            const sepVel = relVx * nx + relVy * ny;
            if (sepVel < 0) {
                const impulse = -1.78 * sepVel;
                puck.vx += impulse * nx + m.vx * 0.35;
                puck.vy += impulse * ny + m.vy * 0.35;
            } else {
                puck.vx += nx * 4 + m.vx * 0.4;
                puck.vy += ny * 4 + m.vy * 0.4;
            }
            const spd = Math.hypot(puck.vx, puck.vy);
            if (spd > 15.5) {
                puck.vx = (puck.vx / spd) * 15.5;
                puck.vy = (puck.vy / spd) * 15.5;
            }
            shake = Math.min(7, spd * 0.35);
            utils.sfx.play('hit');
            spawnParticles(puck.x - nx * puck.r, puck.y - ny * puck.r, m === p1 ? '#38bdf8' : '#fb7185', 10);
            if (m === p1) arcadeScore += 15;
        }
    }

    function update() {
        if (utils.paused || isGameOver) return;
        if (shake > 0) shake *= 0.85;
        if (shake < 0.2) shake = 0;

        // Keyboard fallback for P1
        const kspd = 7.5;
        if (keys['w'] || keys['W'] || keys['ArrowUp']) p1.y -= kspd;
        if (keys['s'] || keys['S'] || keys['ArrowDown']) p1.y += kspd;
        if (keys['a'] || keys['A'] || keys['ArrowLeft']) p1.x -= kspd;
        if (keys['d'] || keys['D'] || keys['ArrowRight']) p1.x += kspd;
        p1.x = Math.max(RINK.x + p1.r, Math.min(W / 2 - p1.r - 4, p1.x));
        p1.y = Math.max(RINK.y + p1.r, Math.min(RINK.y + RINK.h - p1.r, p1.y));

        p1.vx = Math.max(-14, Math.min(14, p1.x - p1.prevX));
        p1.vy = Math.max(-14, Math.min(14, p1.y - p1.prevY));
        p1.prevX = p1.x; p1.prevY = p1.y;

        // AI striker logic
        ai.prevX = ai.x; ai.prevY = ai.y;
        const targetX = puck.x > W / 2 - 20 ? Math.max(W / 2 + ai.r + 8, Math.min(RINK.x + RINK.w - 42, puck.x + 18)) : RINK.x + RINK.w - 75;
        const targetY = puck.x > W / 2 - 60 ? puck.y : H / 2 + (puck.y - H / 2) * 0.45;
        const adx = targetX - ai.x, ady = targetY - ai.y;
        const adist = Math.hypot(adx, ady);
        if (adist > 2) {
            const step = Math.min(5.6, adist);
            ai.x += (adx / adist) * step;
            ai.y += (ady / adist) * step;
        }
        ai.x = Math.max(W / 2 + ai.r + 4, Math.min(RINK.x + RINK.w - ai.r, ai.x));
        ai.y = Math.max(RINK.y + ai.r, Math.min(RINK.y + RINK.h - ai.r, ai.y));
        ai.vx = ai.x - ai.prevX; ai.vy = ai.y - ai.prevY;

        for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.x += pt.vx; pt.y += pt.vy; pt.life -= pt.decay;
            if (pt.life <= 0) particles.splice(i, 1);
        }

        if (serveTimer > 0) { serveTimer--; return; }

        puck.trail.push({ x: puck.x, y: puck.y });
        if (puck.trail.length > 7) puck.trail.shift();

        puck.x += puck.vx;
        puck.y += puck.vy;
        puck.vx *= 0.993;
        puck.vy *= 0.993;

        // Top & bottom rink walls
        if (puck.y - puck.r < RINK.y) { puck.y = RINK.y + puck.r; puck.vy = Math.abs(puck.vy) * 0.92; utils.sfx.play('wall'); }
        else if (puck.y + puck.r > RINK.y + RINK.h) { puck.y = RINK.y + RINK.h - puck.r; puck.vy = -Math.abs(puck.vy) * 0.92; utils.sfx.play('wall'); }

        // Left / Right walls (excluding goal mouth)
        const inGoalY = puck.y > GOAL_Y1 + puck.r * 0.4 && puck.y < GOAL_Y2 - puck.r * 0.4;
        if (!inGoalY) {
            if (puck.x - puck.r < RINK.x) { puck.x = RINK.x + puck.r; puck.vx = Math.abs(puck.vx) * 0.92; utils.sfx.play('wall'); }
            else if (puck.x + puck.r > RINK.x + RINK.w) { puck.x = RINK.x + RINK.w - puck.r; puck.vx = -Math.abs(puck.vx) * 0.92; utils.sfx.play('wall'); }
        }

        // Goals
        if (puck.x < RINK.x - puck.r) {
            ai.score++; shake = 10; utils.sfx.play('losePoint');
            spawnParticles(RINK.x, puck.y, '#fb7185', 20);
            if (ai.score >= WIN_SCORE) { isGameOver = true; winner = 'ai'; utils.sfx.play('gameover'); newRecord = utils.highScore.set('airhockey', arcadeScore); }
            else resetPuck(1);
            return;
        } else if (puck.x > RINK.x + RINK.w + puck.r) {
            p1.score++; arcadeScore += 150; shake = 10; utils.sfx.play('score');
            spawnParticles(RINK.x + RINK.w, puck.y, '#38bdf8', 20);
            if (p1.score >= WIN_SCORE) { isGameOver = true; winner = 'p1'; arcadeScore += 300; utils.sfx.play('win'); newRecord = utils.highScore.set('airhockey', arcadeScore); }
            else resetPuck(-1);
            return;
        }

        collideMallet(p1);
        collideMallet(ai);
    }

    function drawMallet(m, color, rim) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath(); ctx.arc(m.x + 3, m.y + 4, m.r, 0, Math.PI * 2); ctx.fill();

        const g = ctx.createRadialGradient(m.x - 6, m.y - 6, 4, m.x, m.y, m.r);
        g.addColorStop(0, rim); g.addColorStop(0.75, color); g.addColorStop(1, '#0f172a');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();

        // Inner handle knob
        ctx.fillStyle = '#0f172a';
        ctx.beginPath(); ctx.arc(m.x, m.y, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = rim;
        ctx.beginPath(); ctx.arc(m.x - 2, m.y - 2, 4, 0, Math.PI * 2); ctx.fill();
    }

    function draw() {
        ctx.save();
        if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

        // Outer Aluminum Frame
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(0, 0, W, H);

        // Glossy Ice-White Rink Surface
        const rg = ctx.createLinearGradient(0, RINK.y, 0, RINK.y + RINK.h);
        rg.addColorStop(0, '#e2e8f0');
        rg.addColorStop(0.5, '#f8fafc');
        rg.addColorStop(1, '#cbd5e1');
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.roundRect(RINK.x, RINK.y, RINK.w, RINK.h, 24); ctx.fill();

        // Rink Markings (Center line, circles, goal creases)
        ctx.strokeStyle = 'rgba(225, 29, 72, 0.45)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(W / 2, RINK.y); ctx.lineTo(W / 2, RINK.y + RINK.h); ctx.stroke();
        ctx.beginPath(); ctx.arc(W / 2, H / 2, 54, 0, Math.PI * 2); ctx.stroke();

        ctx.strokeStyle = 'rgba(2, 132, 199, 0.45)';
        ctx.beginPath(); ctx.arc(RINK.x, H / 2, 68, -Math.PI / 2, Math.PI / 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(RINK.x + RINK.w, H / 2, 68, Math.PI / 2, -Math.PI / 2); ctx.stroke();

        // Goal Slots
        ctx.fillStyle = '#090d16';
        ctx.fillRect(RINK.x - 10, GOAL_Y1, 12, GOAL_H);
        ctx.fillRect(RINK.x + RINK.w - 2, GOAL_Y1, 12, GOAL_H);

        // Puck Trail & 3D Puck
        for (let i = 0; i < puck.trail.length; i++) {
            const t = puck.trail[i];
            ctx.fillStyle = `rgba(15, 23, 42, ${((i + 1) / puck.trail.length) * 0.16})`;
            ctx.beginPath(); ctx.arc(t.x, t.y, puck.r * 0.85, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath(); ctx.arc(puck.x + 2, puck.y + 3, puck.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath(); ctx.arc(puck.x, puck.y, puck.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath(); ctx.arc(puck.x, puck.y, 5, 0, Math.PI * 2); ctx.fill();

        drawMallet(p1, '#0284c7', '#7dd3fc');
        drawMallet(ai, '#be123c', '#fda4af');

        for (const pt of particles) {
            ctx.globalAlpha = Math.max(0, pt.life);
            ctx.fillStyle = pt.color;
            ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
        }
        ctx.globalAlpha = 1;

        // Scoreboard
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.beginPath(); ctx.roundRect(W / 2 - 90, 4, 180, 28, 8); ctx.fill();
        ctx.textAlign = 'center'; ctx.font = '900 18px Outfit, sans-serif';
        ctx.fillStyle = '#38bdf8'; ctx.fillText(p1.score, W / 2 - 38, 24);
        ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 11px Inter, sans-serif'; ctx.fillText('FIRST TO 7', W / 2, 22);
        ctx.font = '900 18px Outfit, sans-serif'; ctx.fillStyle = '#fb7185'; ctx.fillText(ai.score, W / 2 + 38, 24);

        if (isGameOver) {
            ctx.fillStyle = 'rgba(9, 13, 22, 0.84)'; ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center';
            ctx.fillStyle = winner === 'p1' ? '#38bdf8' : '#fb7185';
            ctx.font = '900 42px Outfit, sans-serif';
            ctx.fillText(winner === 'p1' ? 'YOU WIN!' : 'AI WINS!', W / 2, H / 2 - 42);
            ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText(`Match: ${p1.score} - ${ai.score}   |   Score: ${arcadeScore}`, W / 2, H / 2 + 2);
            if (newRecord) {
                ctx.fillStyle = '#fde047'; ctx.font = 'bold 16px Inter, sans-serif';
                ctx.fillText('🏆 NEW HIGH SCORE!', W / 2, H / 2 + 36);
            }
            ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 15px Inter, sans-serif';
            ctx.fillText('Press SPACE / R or Click for Rematch', W / 2, H / 2 + 78);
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
