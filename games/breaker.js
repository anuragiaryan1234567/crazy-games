window.initBreakerGame = () => {
    const canvas = document.getElementById('breakerCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const utils = window.gameUtils;

    const W = canvas.width; // 800
    const H = canvas.height; // 480
    const HUD_H = 40;

    let level = 1, score = 0, lives = 3, combo = 0, shake = 0, isGameOver = false, newRecord = false, deathDelay = 0;
    let paddle, balls, bricks, powerups, lasers, particles, floatingTexts;
    const keys = {};

    const ROW_COLORS = [
        { main: '#e11d48', hi: '#fb7185' },
        { main: '#ea580c', hi: '#fb923c' },
        { main: '#ca8a04', hi: '#facc15' },
        { main: '#059669', hi: '#34d399' },
        { main: '#0284c7', hi: '#38bdf8' },
        { main: '#7c3aed', hi: '#a78bfa' }
    ];

    function spawnParticles(x, y, color, count = 12, speed = 3.8) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = 1 + Math.random() * speed;
            particles.push({
                x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                life: 1, decay: 0.03 + Math.random() * 0.03,
                size: 2 + Math.random() * 3, color
            });
        }
    }

    function addText(x, y, text, color = '#fff') {
        floatingTexts.push({ x, y, text, color, life: 1 });
    }

    function createBall(attached = false) {
        const angle = -Math.PI / 2 + (Math.random() * 0.5 - 0.25);
        const speed = Math.min(8.2, 5.8 + (level - 1) * 0.35);
        return {
            x: paddle.x + paddle.w / 2,
            y: paddle.y - 9,
            r: 8,
            dx: Math.cos(angle) * speed,
            dy: Math.sin(angle) * speed,
            speed,
            attached,
            fireTimer: 0,
            trail: []
        };
    }

    function buildLevel(lvl) {
        bricks = [];
        powerups = [];
        lasers = [];
        const cols = 10;
        const rows = Math.min(7, 4 + Math.floor(lvl / 2));
        const padX = 44, gap = 6;
        const bw = (W - padX * 2 - gap * (cols - 1)) / cols;
        const bh = 22;
        const startY = HUD_H + 34;

        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                // Checker/arch gaps on higher levels
                if (lvl >= 2 && r === rows - 1 && (c === 2 || c === 7)) continue;
                let kind = 'normal';
                let hp = 1;
                if (lvl >= 3 && r === rows - 1 && (c === 3 || c === 6)) {
                    kind = 'solid'; hp = 999;
                } else if ((r === 0 && lvl >= 2) || (lvl >= 3 && (r + c) % 7 === 0)) {
                    kind = 'steel'; hp = 2;
                } else if ((r === 2 && c === 4) || (r === 2 && c === 5) || Math.random() < 0.08) {
                    kind = 'bomb'; hp = 1;
                }

                const col = ROW_COLORS[r % ROW_COLORS.length];
                bricks.push({
                    x: padX + c * (bw + gap),
                    y: startY + r * (bh + gap),
                    w: bw, h: bh,
                    hp, maxHp: hp,
                    kind,
                    color: col.main,
                    hi: col.hi,
                    hitFlash: 0
                });
            }
        }
    }

    function resetGame() {
        level = 1; score = 0; lives = 3; combo = 0;
        isGameOver = false; newRecord = false; deathDelay = 0;
        paddle = {
            x: W / 2 - 58, y: H - 36,
            prevX: W / 2 - 58, vx: 0,
            w: 116, baseW: 116, h: 16,
            wideTimer: 0, laserTimer: 0, laserCooldown: 0
        };
        particles = []; floatingTexts = [];
        buildLevel(1);
        balls = [createBall(true)];
    }

    function launchAttachedBalls() {
        let launched = false;
        for (const b of balls) {
            if (b.attached) {
                b.attached = false;
                launched = true;
            }
        }
        if (launched) utils.sfx.play('hit');
    }

    function maybeDropPowerup(bx, by) {
        if (Math.random() > 0.23) return;
        const pool = [
            { type: 'WIDE', color: '#38bdf8', label: 'WIDE' },
            { type: 'MULTI', color: '#a855f7', label: 'x3' },
            { type: 'LASER', color: '#f43f5e', label: 'LASER' },
            { type: 'FIRE', color: '#f97316', label: 'FIRE' },
            { type: 'LIFE', color: '#22c55e', label: '+1' }
        ];
        const pick = pool[Math.floor(Math.random() * pool.length)];
        powerups.push({ x: bx, y: by, vy: 2.4, w: 42, h: 18, ...pick });
    }

    function damageBrick(b, idx, fromChain = false) {
        if (b.kind === 'solid') {
            b.hitFlash = 6;
            utils.sfx.play('block');
            spawnParticles(b.x + b.w / 2, b.y + b.h / 2, '#cbd5e1', 6, 2.5);
            return;
        }
        b.hp--;
        b.hitFlash = 6;
        if (b.hp <= 0) {
            combo++;
            const pts = (b.kind === 'steel' ? 35 : 15) + Math.min(30, combo * 2);
            score += pts;
            const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
            spawnParticles(cx, cy, b.kind === 'bomb' ? '#f97316' : b.hi, 12, 3.8);
            if (!fromChain) utils.sfx.play(b.kind === 'bomb' ? 'explosion' : 'coin');
            if (combo >= 5 && combo % 5 === 0) addText(cx, cy, `${combo}x COMBO!`, '#fde047');

            const wasBomb = b.kind === 'bomb';
            bricks.splice(idx, 1);
            maybeDropPowerup(cx, cy);

            if (wasBomb) {
                shake = 9;
                addText(cx, cy, 'BLAST!', '#fb923c');
                for (let k = bricks.length - 1; k >= 0; k--) {
                    const nb = bricks[k];
                    if (Math.hypot((nb.x + nb.w / 2) - cx, (nb.y + nb.h / 2) - cy) < 88) {
                        damageBrick(nb, k, true);
                    }
                }
            }
        } else {
            utils.sfx.play('block');
            spawnParticles(b.x + b.w / 2, b.y + b.h / 2, '#e2e8f0', 6, 2.5);
        }
    }

    const onKeyDown = (e) => {
        keys[e.key] = true; keys[e.code] = true;
        if (isGameOver) {
            if (deathDelay <= 0 && (e.code === 'Space' || e.key === 'r' || e.key === 'R' || e.key === 'Enter')) resetGame();
            return;
        }
        if (e.code === 'Space') {
            launchAttachedBalls();
            if (paddle.laserTimer > 0 && paddle.laserCooldown <= 0 && !utils.paused) {
                paddle.laserCooldown = 16;
                lasers.push({ x: paddle.x + 10, y: paddle.y - 10, vy: -10 });
                lasers.push({ x: paddle.x + paddle.w - 10, y: paddle.y - 10, vy: -10 });
                utils.sfx.play('slash');
            }
        } else if (e.key === 'r' || e.key === 'R') {
            resetGame();
        }
    };
    const onKeyUp = (e) => { keys[e.key] = false; keys[e.code] = false; };
    const onMouseMove = (e) => {
        if (isGameOver || utils.paused) return;
        const rect = canvas.getBoundingClientRect();
        const mx = (e.clientX - rect.left) * (W / rect.width);
        paddle.x = Math.max(10, Math.min(W - paddle.w - 10, mx - paddle.w / 2));
    };
    const onClick = () => {
        if (isGameOver && deathDelay <= 0) { resetGame(); return; }
        launchAttachedBalls();
        if (paddle.laserTimer > 0 && paddle.laserCooldown <= 0 && !utils.paused) {
            paddle.laserCooldown = 16;
            lasers.push({ x: paddle.x + 10, y: paddle.y - 10, vy: -10 });
            lasers.push({ x: paddle.x + paddle.w - 10, y: paddle.y - 10, vy: -10 });
            utils.sfx.play('slash');
        }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('click', onClick);

    utils.registerCleanup(() => {
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('keyup', onKeyUp);
        canvas.removeEventListener('mousemove', onMouseMove);
        canvas.removeEventListener('click', onClick);
    });

    function update() {
        if (deathDelay > 0) deathDelay--;
        if (utils.paused || isGameOver) return;

        if (shake > 0) shake *= 0.85;
        if (shake < 0.2) shake = 0;

        paddle.prevX = paddle.x;
        if (paddle.wideTimer > 0) { paddle.wideTimer--; paddle.w = paddle.baseW * 1.45; }
        else paddle.w = paddle.baseW;
        if (paddle.laserTimer > 0) paddle.laserTimer--;
        if (paddle.laserCooldown > 0) paddle.laserCooldown--;

        if (keys['ArrowLeft'] || keys['a'] || keys['A']) paddle.x -= 8.5;
        if (keys['ArrowRight'] || keys['d'] || keys['D']) paddle.x += 8.5;
        paddle.x = Math.max(10, Math.min(W - paddle.w - 10, paddle.x));
        paddle.vx = paddle.x - paddle.prevX;

        // Lasers
        for (let i = lasers.length - 1; i >= 0; i--) {
            const l = lasers[i];
            l.y += l.vy;
            if (l.y < HUD_H) { lasers.splice(i, 1); continue; }
            for (let j = bricks.length - 1; j >= 0; j--) {
                const b = bricks[j];
                if (l.x >= b.x && l.x <= b.x + b.w && l.y >= b.y && l.y <= b.y + b.h) {
                    damageBrick(b, j);
                    lasers.splice(i, 1);
                    break;
                }
            }
        }

        // Powerups
        for (let i = powerups.length - 1; i >= 0; i--) {
            const p = powerups[i];
            p.y += p.vy;
            if (p.x + p.w / 2 > paddle.x && p.x - p.w / 2 < paddle.x + paddle.w &&
                p.y + p.h / 2 > paddle.y && p.y - p.h / 2 < paddle.y + paddle.h) {
                utils.sfx.play('powerup');
                spawnParticles(p.x, p.y, p.color, 14, 3);
                if (p.type === 'WIDE') { paddle.wideTimer = 600; addText(p.x, p.y, 'WIDE PADDLE!', p.color); }
                else if (p.type === 'LASER') { paddle.laserTimer = 600; addText(p.x, p.y, 'TWIN LASERS!', p.color); }
                else if (p.type === 'FIRE') {
                    balls.forEach(b => b.fireTimer = 420);
                    addText(p.x, p.y, 'FIREBALL!', p.color);
                } else if (p.type === 'LIFE') {
                    lives = Math.min(5, lives + 1);
                    addText(p.x, p.y, '+1 LIFE!', p.color);
                } else if (p.type === 'MULTI') {
                    const base = balls[0];
                    if (base && balls.length < 6) {
                        base.attached = false;
                        for (const off of [-0.45, 0.45]) {
                            const nb = createBall(false);
                            nb.x = base.x; nb.y = base.y;
                            const spd = Math.hypot(base.dx, base.dy);
                            const ang = Math.atan2(base.dy, base.dx) + off;
                            nb.dx = Math.cos(ang) * spd;
                            nb.dy = Math.sin(ang) * spd;
                            balls.push(nb);
                        }
                    }
                    addText(p.x, p.y, 'MULTI-BALL!', p.color);
                }
                powerups.splice(i, 1);
                continue;
            }
            if (p.y > H + 25) powerups.splice(i, 1);
        }

        // Balls
        for (let bi = balls.length - 1; bi >= 0; bi--) {
            const b = balls[bi];
            if (b.fireTimer > 0) b.fireTimer--;

            if (b.attached) {
                b.x = paddle.x + paddle.w / 2;
                b.y = paddle.y - b.r - 1;
                continue;
            }

            b.trail.push({ x: b.x, y: b.y });
            if (b.trail.length > 8) b.trail.shift();

            b.x += b.dx;
            b.y += b.dy;

            // Walls
            if (b.x - b.r < 10) { b.x = 10 + b.r; b.dx = Math.abs(b.dx); utils.sfx.play('wall'); }
            else if (b.x + b.r > W - 10) { b.x = W - 10 - b.r; b.dx = -Math.abs(b.dx); utils.sfx.play('wall'); }
            if (b.y - b.r < HUD_H + 6) { b.y = HUD_H + 6 + b.r; b.dy = Math.abs(b.dy); utils.sfx.play('wall'); }

            // Paddle bounce
            if (b.dy > 0 && b.y + b.r >= paddle.y && b.y - b.r <= paddle.y + paddle.h &&
                b.x + b.r >= paddle.x && b.x - b.r <= paddle.x + paddle.w) {
                b.y = paddle.y - b.r;
                combo = 0;
                const hit = Math.max(-1, Math.min(1, (b.x - (paddle.x + paddle.w / 2)) / (paddle.w / 2)));
                const angle = -Math.PI / 2 + hit * (Math.PI / 3) + Math.max(-0.18, Math.min(0.18, paddle.vx * 0.02));
                const spd = Math.min(8.8, Math.hypot(b.dx, b.dy) * 1.015);
                b.dx = Math.cos(angle) * spd;
                b.dy = -Math.abs(Math.sin(angle) * spd);
                utils.sfx.play('hit');
                spawnParticles(b.x, paddle.y, '#38bdf8', 7, 2.2);
            }

            // Brick collisions
            for (let j = bricks.length - 1; j >= 0; j--) {
                const br = bricks[j];
                const closestX = Math.max(br.x, Math.min(b.x, br.x + br.w));
                const closestY = Math.max(br.y, Math.min(b.y, br.y + br.h));
                const dist = Math.hypot(b.x - closestX, b.y - closestY);
                if (dist <= b.r) {
                    if (b.fireTimer <= 0 || br.kind === 'solid') {
                        const overlapX = Math.min(Math.abs((b.x + b.r) - br.x), Math.abs((br.x + br.w) - (b.x - b.r)));
                        const overlapY = Math.min(Math.abs((b.y + b.r) - br.y), Math.abs((br.y + br.h) - (b.y - b.r)));
                        if (overlapX < overlapY) b.dx *= -1;
                        else b.dy *= -1;
                    }
                    damageBrick(br, j);
                    break;
                }
            }

            if (b.y - b.r > H) {
                balls.splice(bi, 1);
            }
        }

        if (balls.length === 0) {
            lives--;
            combo = 0;
            utils.sfx.play('losePoint');
            if (lives <= 0) {
                isGameOver = true;
                deathDelay = 25;
                utils.sfx.play('gameover');
                newRecord = utils.highScore.set('breaker', score);
            } else {
                balls = [createBall(true)];
            }
        }

        // Level Clear check (ignore indestructible 'solid' bricks)
        const breakablesLeft = bricks.some(b => b.kind !== 'solid');
        if (!breakablesLeft) {
            level++;
            score += 250;
            utils.sfx.play('win');
            addText(W / 2, H / 2, `STAGE ${level}! +250`, '#fde047');
            buildLevel(level);
            balls = [createBall(true)];
        }

        bricks.forEach(b => { if (b.hitFlash > 0) b.hitFlash--; });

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

        // Brushed Titanium Arena Background
        const bg = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.7);
        bg.addColorStop(0, '#182234');
        bg.addColorStop(1, '#090d16');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        // Steel Side Rails
        ctx.fillStyle = '#334155';
        ctx.fillRect(0, HUD_H, 10, H - HUD_H);
        ctx.fillRect(W - 10, HUD_H, 10, H - HUD_H);
        ctx.fillRect(0, HUD_H, W, 6);

        // Bricks
        for (const br of bricks) {
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            ctx.fillRect(br.x + 2, br.y + 3, br.w, br.h);

            const grad = ctx.createLinearGradient(br.x, br.y, br.x, br.y + br.h);
            if (br.hitFlash > 0) {
                grad.addColorStop(0, '#ffffff');
                grad.addColorStop(1, '#e2e8f0');
            } else if (br.kind === 'solid') {
                grad.addColorStop(0, '#94a3b8');
                grad.addColorStop(1, '#334155');
            } else if (br.kind === 'steel') {
                grad.addColorStop(0, '#cbd5e1');
                grad.addColorStop(1, '#475569');
            } else if (br.kind === 'bomb') {
                grad.addColorStop(0, '#fb923c');
                grad.addColorStop(1, '#9a3412');
            } else {
                grad.addColorStop(0, br.hi);
                grad.addColorStop(1, br.color);
            }
            ctx.fillStyle = grad;
            ctx.beginPath(); ctx.roundRect(br.x, br.y, br.w, br.h, 4); ctx.fill();

            // Top specular edge
            ctx.fillStyle = 'rgba(255,255,255,0.28)';
            ctx.fillRect(br.x + 2, br.y + 1, br.w - 4, 2);

            if (br.kind === 'bomb') {
                ctx.fillStyle = '#0f172a';
                ctx.font = 'bold 11px Inter, sans-serif';
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('TNT', br.x + br.w / 2, br.y + br.h / 2 + 1);
            } else if (br.kind === 'steel' && br.hp === 1) {
                // Fracture crack on damaged steel brick
                ctx.strokeStyle = '#0f172a';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(br.x + 12, br.y + 3);
                ctx.lineTo(br.x + br.w * 0.5, br.y + br.h * 0.55);
                ctx.lineTo(br.x + br.w - 10, br.y + br.h - 3);
                ctx.stroke();
            }
        }

        // Powerup capsules
        for (const p of powerups) {
            ctx.fillStyle = '#0f172a';
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.roundRect(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, 9); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.font = 'bold 10px Inter, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(p.label, p.x, p.y + 1);
        }

        // Lasers
        for (const l of lasers) {
            ctx.fillStyle = '#fb7185';
            ctx.fillRect(l.x - 2, l.y, 4, 14);
        }

        // Brushed Aluminum Paddle
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath(); ctx.roundRect(paddle.x + 3, paddle.y + 5, paddle.w, paddle.h, 8); ctx.fill();

        const pg = ctx.createLinearGradient(paddle.x, paddle.y, paddle.x, paddle.y + paddle.h);
        pg.addColorStop(0, '#f1f5f9');
        pg.addColorStop(0.5, '#94a3b8');
        pg.addColorStop(1, '#334155');
        ctx.fillStyle = pg;
        ctx.beginPath(); ctx.roundRect(paddle.x, paddle.y, paddle.w, paddle.h, 8); ctx.fill();

        // Rubberized cyan ends
        ctx.fillStyle = '#0284c7';
        ctx.beginPath(); ctx.roundRect(paddle.x, paddle.y, 14, paddle.h, [8, 0, 0, 8]); ctx.fill();
        ctx.beginPath(); ctx.roundRect(paddle.x + paddle.w - 14, paddle.y, 14, paddle.h, [0, 8, 8, 0]); ctx.fill();

        if (paddle.laserTimer > 0) {
            ctx.fillStyle = '#f43f5e';
            ctx.fillRect(paddle.x + 8, paddle.y - 6, 4, 6);
            ctx.fillRect(paddle.x + paddle.w - 12, paddle.y - 6, 4, 6);
        }

        // 3D Chrome Balls
        for (const b of balls) {
            const isFire = b.fireTimer > 0;
            for (let i = 0; i < b.trail.length; i++) {
                const t = b.trail[i];
                const alpha = ((i + 1) / b.trail.length) * (isFire ? 0.45 : 0.2);
                ctx.fillStyle = isFire ? `rgba(249,115,22,${alpha})` : `rgba(148,163,184,${alpha})`;
                ctx.beginPath(); ctx.arc(t.x, t.y, b.r * ((i + 1) / b.trail.length) * 0.85, 0, Math.PI * 2); ctx.fill();
            }

            const bgBall = ctx.createRadialGradient(b.x - 3, b.y - 3, 1, b.x, b.y, b.r);
            if (isFire) {
                bgBall.addColorStop(0, '#fef08a'); bgBall.addColorStop(0.5, '#f97316'); bgBall.addColorStop(1, '#9a3412');
            } else {
                bgBall.addColorStop(0, '#ffffff'); bgBall.addColorStop(0.55, '#cbd5e1'); bgBall.addColorStop(1, '#475569');
            }
            ctx.fillStyle = bgBall;
            ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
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
        ctx.fillStyle = '#090d16';
        ctx.fillRect(0, 0, W, HUD_H);
        ctx.textAlign = 'left';
        ctx.font = 'bold 14px Inter, sans-serif';
        ctx.fillStyle = '#f59e0b';
        ctx.fillText(`STAGE ${level}`, 14, 25);
        ctx.fillStyle = '#fff';
        ctx.fillText(`SCORE: ${score}`, 110, 25);
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`BEST: ${utils.highScore.get('breaker')}`, 235, 25);

        if (balls.some(b => b.attached) && !isGameOver) {
            ctx.textAlign = 'center';
            ctx.fillStyle = '#fde047';
            ctx.font = 'bold 13px Inter, sans-serif';
            ctx.fillText('Click or Press SPACE to Launch', W / 2 + 40, 25);
        }

        ctx.textAlign = 'right';
        ctx.font = '17px sans-serif';
        let lifeStr = '';
        for (let i = 0; i < 3; i++) lifeStr += i < lives ? '⚪' : '⚫';
        ctx.fillText(lifeStr, W - 14, 25);

        if (isGameOver) {
            ctx.fillStyle = 'rgba(9, 13, 22, 0.86)';
            ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#f43f5e';
            ctx.font = '900 42px Outfit, sans-serif';
            ctx.fillText('CORE BREACHED', W / 2, H / 2 - 42);
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText(`Stage Reached: ${level}   |   Final Score: ${score}`, W / 2, H / 2 + 2);
            if (newRecord) {
                ctx.fillStyle = '#fde047';
                ctx.font = 'bold 16px Inter, sans-serif';
                ctx.fillText('🏆 NEW HIGH SCORE!', W / 2, H / 2 + 36);
            }
            ctx.fillStyle = '#94a3b8';
            ctx.font = 'bold 15px Inter, sans-serif';
            ctx.fillText('Press SPACE / R or Click to Play Again', W / 2, H / 2 + 78);
        }

        if (utils.paused && !isGameOver) {
            ctx.fillStyle = 'rgba(9, 13, 22, 0.72)';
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
