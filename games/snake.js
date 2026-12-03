window.initSnakeGame = () => {
    const canvas = document.getElementById('snakeCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const utils = window.gameUtils;

    const W = canvas.width; // 800
    const H = canvas.height; // 500
    const HUD_H = 40;
    const CELL = 20;
    const COLS = Math.floor(W / CELL); // 40
    const ROWS = Math.floor((H - HUD_H) / CELL); // 23

    let snake, dir, nextDir, food, bonusFood, obstacles, particles, floatingTexts;
    let score, speedMs, lastStep, isGameOver, newRecord, deathDelay, frameCount;

    function spawnParticles(px, py, color, count = 12) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = 1 + Math.random() * 3.5;
            particles.push({
                x: px, y: py, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                life: 1, decay: 0.03 + Math.random() * 0.03, size: 2 + Math.random() * 2.5, color
            });
        }
    }

    function addText(px, py, text, color = '#fff') {
        floatingTexts.push({ x: px, y: py, text, color, life: 1 });
    }

    function randomFreeCell() {
        for (let t = 0; t < 300; t++) {
            const x = Math.floor(Math.random() * COLS);
            const y = Math.floor(Math.random() * ROWS);
            if (snake.some(s => s.x === x && s.y === y)) continue;
            if (obstacles.some(o => o.x === x && o.y === y)) continue;
            if (food && food.x === x && food.y === y) continue;
            return { x, y };
        }
        return { x: 2, y: 2 };
    }

    function resetGame() {
        snake = [
            { x: 10, y: 11 },
            { x: 9, y: 11 },
            { x: 8, y: 11 },
            { x: 7, y: 11 }
        ];
        dir = { x: 1, y: 0 };
        nextDir = { x: 1, y: 0 };
        obstacles = [];
        particles = [];
        floatingTexts = [];
        score = 0;
        speedMs = 105;
        lastStep = performance.now();
        isGameOver = false;
        newRecord = false;
        deathDelay = 0;
        frameCount = 0;
        bonusFood = null;
        food = randomFreeCell();
    }

    const onKeyDown = (e) => {
        if (isGameOver) {
            if (deathDelay <= 0 && (e.code === 'Space' || e.key === 'r' || e.key === 'R' || e.key === 'Enter')) resetGame();
            return;
        }
        if (e.key === 'r' || e.key === 'R') { resetGame(); return; }
        if ((e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') && dir.y !== 1) nextDir = { x: 0, y: -1 };
        else if ((e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') && dir.y !== -1) nextDir = { x: 0, y: 1 };
        else if ((e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') && dir.x !== 1) nextDir = { x: -1, y: 0 };
        else if ((e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') && dir.x !== -1) nextDir = { x: 1, y: 0 };
    };
    const onClick = () => { if (isGameOver && deathDelay <= 0) resetGame(); };

    document.addEventListener('keydown', onKeyDown);
    canvas.addEventListener('click', onClick);
    utils.registerCleanup(() => {
        document.removeEventListener('keydown', onKeyDown);
        canvas.removeEventListener('click', onClick);
    });

    function step() {
        dir = nextDir;
        const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

        // Wall or self or obstacle collision
        if (head.x < 0 || head.x >= COLS || head.y < 0 || head.y >= ROWS ||
            snake.some(s => s.x === head.x && s.y === head.y) ||
            obstacles.some(o => o.x === head.x && o.y === head.y)) {
            isGameOver = true;
            deathDelay = 22;
            utils.sfx.play('gameover');
            spawnParticles(snake[0].x * CELL + CELL / 2, HUD_H + snake[0].y * CELL + CELL / 2, '#ef4444', 24);
            newRecord = utils.highScore.set('snake', score);
            return;
        }

        snake.unshift(head);

        if (head.x === food.x && head.y === food.y) {
            score += 20;
            speedMs = Math.max(54, speedMs - 1.5);
            utils.sfx.play('coin');
            const px = head.x * CELL + CELL / 2, py = HUD_H + head.y * CELL + CELL / 2;
            spawnParticles(px, py, '#ef4444', 12);
            addText(px, py - 10, '+20', '#fde047');
            food = randomFreeCell();

            // Add rock obstacle every 100 pts (away from snake head)
            if (score % 100 === 0 && obstacles.length < 12) {
                const rock = randomFreeCell();
                if (Math.hypot(rock.x - head.x, rock.y - head.y) > 5) obstacles.push(rock);
            }
            if (!bonusFood && Math.random() < 0.25) {
                const bf = randomFreeCell();
                bonusFood = { x: bf.x, y: bf.y, timer: 110 };
            }
        } else if (bonusFood && head.x === bonusFood.x && head.y === bonusFood.y) {
            score += 60;
            utils.sfx.play('powerup');
            const px = head.x * CELL + CELL / 2, py = HUD_H + head.y * CELL + CELL / 2;
            spawnParticles(px, py, '#facc15', 18);
            addText(px, py - 10, '+60 GOLD!', '#fde047');
            bonusFood = null;
        } else {
            snake.pop();
        }

        if (bonusFood) {
            bonusFood.timer--;
            if (bonusFood.timer <= 0) bonusFood = null;
        }
    }

    function update() {
        frameCount++;
        if (deathDelay > 0) deathDelay--;
        if (utils.paused || isGameOver) return;

        const now = performance.now();
        if (now - lastStep >= speedMs) {
            lastStep = now;
            step();
        }

        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.x += p.vx; p.y += p.vy; p.life -= p.decay;
            if (p.life <= 0) particles.splice(i, 1);
        }
        for (let i = floatingTexts.length - 1; i >= 0; i--) {
            const f = floatingTexts[i];
            f.y -= 0.7; f.life -= 0.024;
            if (f.life <= 0) floatingTexts.splice(i, 1);
        }
    }

    function draw() {
        ctx.fillStyle = '#0c1710';
        ctx.fillRect(0, 0, W, H);

        // Subtle turf tiles
        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                ctx.fillStyle = (r + c) % 2 === 0 ? '#112217' : '#0f1e14';
                ctx.fillRect(c * CELL, HUD_H + r * CELL, CELL, CELL);
            }
        }

        // Rocks
        for (const o of obstacles) {
            const ox = o.x * CELL + CELL / 2, oy = HUD_H + o.y * CELL + CELL / 2;
            ctx.fillStyle = 'rgba(0,0,0,0.45)';
            ctx.beginPath(); ctx.arc(ox + 2, oy + 3, 9, 0, Math.PI * 2); ctx.fill();
            const rg = ctx.createRadialGradient(ox - 3, oy - 3, 1, ox, oy, 9);
            rg.addColorStop(0, '#a8a29e'); rg.addColorStop(1, '#44403c');
            ctx.fillStyle = rg;
            ctx.beginPath(); ctx.arc(ox, oy, 9, 0, Math.PI * 2); ctx.fill();
        }

        // Food (3D Glossy Apple)
        const fx = food.x * CELL + CELL / 2, fy = HUD_H + food.y * CELL + CELL / 2;
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.beginPath(); ctx.ellipse(fx, fy + 7, 7, 3, 0, 0, Math.PI * 2); ctx.fill();
        const ag = ctx.createRadialGradient(fx - 3, fy - 3, 1, fx, fy, 8.5);
        ag.addColorStop(0, '#fca5a5'); ag.addColorStop(0.5, '#ef4444'); ag.addColorStop(1, '#991b1b');
        ctx.fillStyle = ag;
        ctx.beginPath(); ctx.arc(fx, fy, 8.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(fx - 1, fy - 11, 3, 4);

        if (bonusFood) {
            const bx = bonusFood.x * CELL + CELL / 2, by = HUD_H + bonusFood.y * CELL + CELL / 2;
            ctx.fillStyle = '#facc15';
            ctx.beginPath(); ctx.arc(bx, by, 8 + Math.sin(frameCount * 0.25) * 1.5, 0, Math.PI * 2); ctx.fill();
        }

        // Scaled Viper Body
        for (let i = snake.length - 1; i >= 0; i--) {
            const s = snake[i];
            const sx = s.x * CELL + CELL / 2, sy = HUD_H + s.y * CELL + CELL / 2;
            const rad = i === 0 ? 10 : Math.max(5.5, 9.5 - (i / snake.length) * 3.5);
            ctx.fillStyle = 'rgba(0,0,0,0.35)';
            ctx.beginPath(); ctx.arc(sx + 2, sy + 3, rad, 0, Math.PI * 2); ctx.fill();

            ctx.fillStyle = i === 0 ? '#4ade80' : (i % 2 === 0 ? '#16a34a' : '#15803d');
            ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.fill();

            if (i === 0) {
                // Eyes & flicking forked tongue
                if (Math.floor(frameCount / 14) % 2 === 0) {
                    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 1.8;
                    ctx.beginPath();
                    ctx.moveTo(sx + dir.x * 9, sy + dir.y * 9);
                    ctx.lineTo(sx + dir.x * 16, sy + dir.y * 16);
                    ctx.stroke();
                }
                const px = -dir.y, py = dir.x;
                ctx.fillStyle = '#fef08a';
                ctx.beginPath();
                ctx.arc(sx + dir.x * 4 + px * 4, sy + dir.y * 4 + py * 4, 2.2, 0, Math.PI * 2);
                ctx.arc(sx + dir.x * 4 - px * 4, sy + dir.y * 4 - py * 4, 2.2, 0, Math.PI * 2);
                ctx.fill();
            }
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
            ctx.font = 'bold 13px Inter, sans-serif'; ctx.textAlign = 'center';
            ctx.fillText(ft.text, ft.x, ft.y);
        }
        ctx.globalAlpha = 1;

        // HUD
        ctx.fillStyle = '#07100a';
        ctx.fillRect(0, 0, W, HUD_H);
        ctx.textAlign = 'left';
        ctx.font = 'bold 14px Inter, sans-serif';
        ctx.fillStyle = '#4ade80'; ctx.fillText(`LENGTH: ${snake.length}`, 14, 25);
        ctx.fillStyle = '#fff'; ctx.fillText(`SCORE: ${score}`, 130, 25);
        ctx.fillStyle = '#94a3b8'; ctx.fillText(`BEST: ${utils.highScore.get('snake')}`, 250, 25);

        if (isGameOver) {
            ctx.fillStyle = 'rgba(7, 16, 10, 0.85)';
            ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#ef4444'; ctx.font = '900 42px Outfit, sans-serif';
            ctx.fillText('VIPER DOWN!', W / 2, H / 2 - 42);
            ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText(`Length: ${snake.length}   |   Final Score: ${score}`, W / 2, H / 2 + 2);
            if (newRecord) {
                ctx.fillStyle = '#fde047'; ctx.font = 'bold 16px Inter, sans-serif';
                ctx.fillText('🏆 NEW HIGH SCORE!', W / 2, H / 2 + 36);
            }
            ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 15px Inter, sans-serif';
            ctx.fillText('Press SPACE / R or Click to Play Again', W / 2, H / 2 + 78);
        }
        if (utils.paused && !isGameOver) {
            ctx.fillStyle = 'rgba(7, 16, 10, 0.72)'; ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '900 36px Outfit, sans-serif';
            ctx.fillText('PAUSED', W / 2, H / 2);
        }
    }

    resetGame();
    function loop() { update(); draw(); window.currentGameLoop = requestAnimationFrame(loop); }
    loop();
};
