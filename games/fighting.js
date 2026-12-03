window.initFightingGame = () => {
    const canvas = document.getElementById('fightingCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const utils = window.gameUtils;

    const W = canvas.width; // 800
    const H = canvas.height; // 420
    const FLOOR_Y = 345;
    const GRAVITY = 0.62;

    let round = 1, p1RoundWins = 0, aiRoundWins = 0;
    let score = 0, maxCombo = 0, p1Combo = 0, comboResetTimer = 0;
    let roundState = 'intro', stateTimer = 70, hitstop = 0, shake = 0, newRecord = false, frameCount = 0;

    const keys = {};
    let projectiles = [], particles = [], floatingTexts = [], afterimages = [], raindrops = [], ripples = [];

    // Pre-generate city skyline windows once so they don't flicker randomly
    const buildings = [
        { x: 15, h: 145, w: 62, cols: 4, rows: 9 },
        { x: 88, h: 190, w: 54, cols: 3, rows: 12 },
        { x: 152, h: 120, w: 72, cols: 5, rows: 7 },
        { x: 236, h: 165, w: 52, cols: 3, rows: 10 },
        { x: 520, h: 160, w: 58, cols: 4, rows: 10 },
        { x: 590, h: 205, w: 68, cols: 4, rows: 13 },
        { x: 670, h: 135, w: 54, cols: 3, rows: 8 },
        { x: 734, h: 170, w: 56, cols: 3, rows: 11 }
    ].map(b => {
        const wins = [];
        for (let r = 0; r < b.rows; r++) {
            for (let c = 0; c < b.cols; c++) {
                if (Math.random() > 0.45) {
                    wins.push({ r, c, warm: Math.random() > 0.35 });
                }
            }
        }
        return { ...b, wins };
    });

    for (let i = 0; i < 65; i++) {
        raindrops.push({
            x: Math.random() * W,
            y: Math.random() * FLOOR_Y,
            len: 10 + Math.random() * 12,
            spd: 9 + Math.random() * 5
        });
    }

    function createFighter(x, jacket, trim, facingRight) {
        return {
            x, y: FLOOR_Y - 88,
            w: 44, h: 88,
            vx: 0, vy: 0,
            color: trim,
            jacket,
            trim,
            hp: 100, maxHp: 100,
            energy: 30, maxEnergy: 100,
            facingRight,
            grounded: true,
            blocking: false,
            attackTimer: 0,
            attackCooldown: 0,
            attackHitDone: false,
            comboStep: 0,
            comboWindow: 0,
            dashTimer: 0,
            dashCooldown: 0,
            hitFlash: 0,
            stunTimer: 0,
            telegraphTimer: 0,
            aiDecisionTimer: 20,
            aiMode: 'approach'
        };
    }

    let p1 = createFighter(150, '#1e3a8a', '#38bdf8', true);
    let ai = createFighter(606, '#7f1d1d', '#fb7185', false);

    function spawnParticles(x, y, color, count = 14, speed = 4.5) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = 1 + Math.random() * speed;
            particles.push({
                x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                life: 1, decay: 0.03 + Math.random() * 0.03,
                size: 2 + Math.random() * 3.5, color
            });
        }
    }

    function addText(x, y, text, color = '#fff', size = 15) {
        floatingTexts.push({ x, y, text, color, size, life: 1 });
    }

    function startRound(roundNum) {
        round = roundNum;
        p1 = createFighter(150, '#1e3a8a', '#38bdf8', true);
        ai = createFighter(606, '#7f1d1d', '#fb7185', false);
        projectiles = []; afterimages = []; p1Combo = 0;
        roundState = 'intro'; stateTimer = 65;
    }

    function startMatch() {
        p1RoundWins = 0; aiRoundWins = 0; score = 0; maxCombo = 0; newRecord = false;
        particles = []; floatingTexts = [];
        startRound(1);
    }

    function triggerAttack(f, isHeavy = false) {
        if (f.attackTimer > 0 || f.attackCooldown > 0 || f.stunTimer > 0 || f.blocking) return;
        if (isHeavy) {
            if (f.energy < 40) return;
            f.energy -= 40;
            f.attackTimer = 16; f.attackCooldown = 22; f.attackHitDone = false;
            utils.sfx.play('dash');
            const dir = f.facingRight ? 1 : -1;
            projectiles.push({
                owner: f === p1 ? 'p1' : 'ai',
                x: f.x + (f.facingRight ? f.w + 4 : -24),
                y: f.y + 28,
                vx: dir * 10.5,
                w: 28, h: 18, dmg: 22, color: f.trim
            });
            addText(f.x + f.w / 2, f.y - 12, 'CHI WAVE!', f.trim, 13);
            return;
        }
        f.comboStep = f.comboWindow > 0 ? (f.comboStep % 3) + 1 : 1;
        f.attackTimer = f.comboStep === 3 ? 16 : 12;
        f.attackCooldown = f.comboStep === 3 ? 16 : 9;
        f.attackHitDone = false;
        f.comboWindow = 32;
        utils.sfx.play('slash');
    }

    function triggerDash(f, dir) {
        if (f.dashCooldown > 0 || f.stunTimer > 0) return;
        f.dashTimer = 10; f.dashCooldown = 36; f.vx = dir * 13;
        utils.sfx.play('dash');
    }

    function applyDamage(attacker, defender, rawDmg, knockX, knockY = -3, isHeavy = false) {
        let dmg = rawDmg;
        if (defender.dashTimer > 0) {
            addText(defender.x + defender.w / 2, defender.y - 10, 'EVADE!', '#38bdf8', 13);
            return;
        }
        if (defender.blocking) {
            dmg = Math.max(2, Math.round(rawDmg * 0.2));
            defender.vx = knockX * 0.4;
            defender.energy = Math.min(100, defender.energy + 10);
            utils.sfx.play('block');
            spawnParticles(defender.x + defender.w / 2, defender.y + 34, '#fde047', 12, 3.5);
            addText(defender.x + defender.w / 2, defender.y - 10, `PARRIED -${dmg}`, '#fde047', 13);
        } else {
            defender.hp = Math.max(0, defender.hp - dmg);
            defender.hitFlash = 9;
            defender.stunTimer = isHeavy ? 18 : 10;
            defender.vx = knockX;
            if (defender.grounded) defender.vy = knockY;
            defender.grounded = false;
            hitstop = isHeavy ? 5 : 3;
            shake = isHeavy ? 11 : 6;
            utils.sfx.play(isHeavy ? 'heavy' : 'hit');
            spawnParticles(defender.x + defender.w / 2, defender.y + 34, '#fef08a', isHeavy ? 20 : 12, isHeavy ? 5.5 : 4);
            addText(defender.x + defender.w / 2, defender.y - 10, `-${dmg}`, isHeavy ? '#fde047' : '#fff', isHeavy ? 18 : 15);
            if (attacker === p1) {
                p1Combo++; comboResetTimer = 95;
                if (p1Combo > maxCombo) maxCombo = p1Combo;
                score += dmg * 5 + (p1Combo > 1 ? p1Combo * 15 : 0);
            }
        }
        attacker.energy = Math.min(100, attacker.energy + 14);
        defender.energy = Math.min(100, defender.energy + 8);
    }

    const onKeyDown = (e) => {
        const wasDown = keys[e.key] || keys[e.code];
        keys[e.key] = true; keys[e.code] = true;
        if (roundState === 'matchover') {
            if (!wasDown && (e.code === 'Space' || e.key === 'r' || e.key === 'R' || e.key === 'Enter')) startMatch();
            return;
        }
        if (roundState !== 'fight' || utils.paused) return;
        if (!wasDown) {
            if (e.code === 'Space' || e.key === 'j' || e.key === 'J') triggerAttack(p1, false);
            else if (e.key === 'e' || e.key === 'E' || e.key === 'k' || e.key === 'K') triggerAttack(p1, true);
            else if (e.key === 'Shift' || e.key === 'l' || e.key === 'L') {
                let dir = p1.facingRight ? 1 : -1;
                if (keys['a'] || keys['A'] || keys['ArrowLeft']) dir = -1;
                else if (keys['d'] || keys['D'] || keys['ArrowRight']) dir = 1;
                triggerDash(p1, dir);
            } else if ((e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') && p1.grounded && p1.stunTimer <= 0) {
                p1.vy = -12.5; p1.grounded = false; utils.sfx.play('dash');
            }
        }
    };
    const onKeyUp = (e) => { keys[e.key] = false; keys[e.code] = false; };
    const onClick = () => { if (roundState === 'matchover') startMatch(); };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('click', onClick);

    utils.registerCleanup(() => {
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('keyup', onKeyUp);
        canvas.removeEventListener('click', onClick);
    });

    function updateFighterPhysics(f, opponent) {
        if (f.attackTimer > 0) f.attackTimer--;
        if (f.attackCooldown > 0) f.attackCooldown--;
        if (f.comboWindow > 0) f.comboWindow--;
        if (f.dashTimer > 0) {
            f.dashTimer--;
            if (frameCount % 2 === 0) afterimages.push({ x: f.x, y: f.y, w: f.w, h: f.h, color: f.trim, life: 0.65 });
        }
        if (f.dashCooldown > 0) f.dashCooldown--;
        if (f.hitFlash > 0) f.hitFlash--;
        if (f.stunTimer > 0) f.stunTimer--;

        if (f.dashTimer <= 0 && f.attackTimer <= 0 && f.stunTimer <= 0) {
            f.facingRight = (opponent.x + opponent.w / 2) >= (f.x + f.w / 2);
        }

        f.x += f.vx; f.y += f.vy;
        if (!f.grounded) {
            f.vy += GRAVITY;
            if (f.y + f.h >= FLOOR_Y) { f.y = FLOOR_Y - f.h; f.vy = 0; f.grounded = true; }
        }
        if (f.dashTimer <= 0) f.vx *= 0.76;
        f.x = Math.max(18, Math.min(W - f.w - 18, f.x));
        f.energy = Math.min(100, f.energy + 0.06);
    }

    function updateAI() {
        if (ai.stunTimer > 0) { ai.blocking = false; ai.telegraphTimer = 0; return; }
        for (const pr of projectiles) {
            if (pr.owner === 'p1' && Math.abs(pr.x - ai.x) < 130 && ai.grounded && Math.random() < 0.14) {
                ai.vy = -12; ai.grounded = false; return;
            }
        }
        if (ai.telegraphTimer > 0) {
            ai.telegraphTimer--;
            if (ai.telegraphTimer === 0) {
                const useWave = ai.energy >= 40 && Math.abs(p1.x - ai.x) > 150 && Math.random() < 0.45;
                triggerAttack(ai, useWave);
            }
            return;
        }
        const dx = (p1.x + p1.w / 2) - (ai.x + ai.w / 2);
        const dist = Math.abs(dx);
        const aiAggro = 0.03 + round * 0.015;
        ai.aiDecisionTimer--;
        if (ai.aiDecisionTimer <= 0) {
            ai.aiDecisionTimer = 14 + Math.floor(Math.random() * 16);
            if (p1.attackTimer > 0 && dist < 110 && Math.random() < 0.35 + round * 0.1) ai.aiMode = 'block';
            else if (dist > 84) ai.aiMode = 'approach';
            else ai.aiMode = Math.random() < 0.25 ? 'retreat' : 'attack';
        }
        ai.blocking = (ai.aiMode === 'block');
        if (ai.aiMode === 'approach' && ai.dashTimer <= 0) {
            ai.vx = Math.sign(dx) * (3.2 + round * 0.45);
            if (dist > 220 && ai.energy >= 40 && Math.random() < aiAggro) ai.telegraphTimer = 18;
        } else if (ai.aiMode === 'retreat' && ai.dashTimer <= 0) {
            ai.vx = -Math.sign(dx) * 3.0;
        } else if (ai.aiMode === 'attack' && ai.attackCooldown <= 0 && ai.attackTimer <= 0) {
            ai.telegraphTimer = Math.max(10, 18 - round * 2);
        }
    }

    function checkMeleeHits(attacker, defender) {
        if (attacker.attackTimer > 0 && !attacker.attackHitDone && attacker.attackTimer <= 10) {
            const reach = attacker.comboStep === 3 ? 74 : 62;
            const hitX = attacker.facingRight ? attacker.x + attacker.w : attacker.x - reach;
            const hitY = attacker.y + 12, hitH = 56;
            if (hitX < defender.x + defender.w && hitX + reach > defender.x &&
                hitY < defender.y + defender.h && hitY + hitH > defender.y) {
                attacker.attackHitDone = true;
                const isFinisher = attacker.comboStep === 3;
                const dmg = isFinisher ? 16 : 9;
                const knockX = (attacker.facingRight ? 1 : -1) * (isFinisher ? 10 : 5);
                applyDamage(attacker, defender, dmg, knockX, isFinisher ? -6 : -2.5, isFinisher);
            }
        }
    }

    function update() {
        if (utils.paused) return;
        frameCount++;

        // Rain & wet floor ripples always animate
        for (const r of raindrops) {
            r.x -= 2.2; r.y += r.spd;
            if (r.y > FLOOR_Y) {
                if (Math.random() < 0.35) ripples.push({ x: r.x, y: FLOOR_Y + 4 + Math.random() * 30, r: 1, life: 0.7 });
                r.y = -15; r.x = Math.random() * (W + 80);
            }
        }
        for (let i = ripples.length - 1; i >= 0; i--) {
            ripples[i].r += 0.45; ripples[i].life -= 0.04;
            if (ripples[i].life <= 0) ripples.splice(i, 1);
        }

        if (shake > 0) shake *= 0.85;
        if (shake < 0.2) shake = 0;

        for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.x += pt.vx; pt.y += pt.vy; pt.life -= pt.decay;
            if (pt.life <= 0) particles.splice(i, 1);
        }
        for (let i = floatingTexts.length - 1; i >= 0; i--) {
            const ft = floatingTexts[i];
            ft.y -= 0.8; ft.life -= 0.022;
            if (ft.life <= 0) floatingTexts.splice(i, 1);
        }
        for (let i = afterimages.length - 1; i >= 0; i--) {
            afterimages[i].life -= 0.08;
            if (afterimages[i].life <= 0) afterimages.splice(i, 1);
        }

        if (hitstop > 0) { hitstop--; return; }

        if (roundState === 'intro') {
            stateTimer--;
            if (stateTimer <= 0) { roundState = 'fight'; utils.sfx.play('score'); }
            return;
        }
        if (roundState === 'ko') {
            stateTimer--;
            if (stateTimer <= 0) {
                if (p1RoundWins >= 2 || aiRoundWins >= 2) {
                    if (p1RoundWins >= 2) { score += 400 + p1.hp * 3; utils.sfx.play('win'); }
                    else utils.sfx.play('gameover');
                    newRecord = utils.highScore.set('fighting', score);
                    roundState = 'matchover';
                } else startRound(round + 1);
            }
            return;
        }
        if (roundState !== 'fight') return;

        if (comboResetTimer > 0) { comboResetTimer--; if (comboResetTimer === 0) p1Combo = 0; }

        p1.blocking = (keys['s'] || keys['S'] || keys['ArrowDown']) && p1.grounded && p1.attackTimer <= 0 && p1.stunTimer <= 0;
        if (!p1.blocking && p1.dashTimer <= 0 && p1.stunTimer <= 0) {
            if (keys['a'] || keys['A'] || keys['ArrowLeft']) p1.vx = -5.2;
            if (keys['d'] || keys['D'] || keys['ArrowRight']) p1.vx = 5.2;
        }

        updateAI();
        updateFighterPhysics(p1, ai);
        updateFighterPhysics(ai, p1);
        checkMeleeHits(p1, ai);
        checkMeleeHits(ai, p1);

        for (let i = projectiles.length - 1; i >= 0; i--) {
            const pr = projectiles[i];
            pr.x += pr.vx;
            if (frameCount % 2 === 0) spawnParticles(pr.x + pr.w / 2, pr.y + pr.h / 2, pr.color, 2, 1.5);
            const target = pr.owner === 'p1' ? ai : p1;
            const attacker = pr.owner === 'p1' ? p1 : ai;
            if (pr.x < target.x + target.w && pr.x + pr.w > target.x &&
                pr.y < target.y + target.h && pr.y + pr.h > target.y) {
                applyDamage(attacker, target, pr.dmg, Math.sign(pr.vx) * 9, -5, true);
                projectiles.splice(i, 1);
                continue;
            }
            if (pr.x < -40 || pr.x > W + 40) projectiles.splice(i, 1);
        }

        if (p1.hp <= 0 || ai.hp <= 0) {
            roundState = 'ko'; stateTimer = 85; shake = 16; utils.sfx.play('explosion');
            if (ai.hp <= 0) { p1RoundWins++; score += 200; spawnParticles(ai.x + ai.w / 2, ai.y + ai.h / 2, '#fb7185', 28, 6); }
            else { aiRoundWins++; spawnParticles(p1.x + p1.w / 2, p1.y + p1.h / 2, '#38bdf8', 28, 6); }
        }
    }

    function drawBackground() {
        // Moody rainy night sky
        const sky = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
        sky.addColorStop(0, '#090d16');
        sky.addColorStop(0.6, '#131b2e');
        sky.addColorStop(1, '#1e293b');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, W, FLOOR_Y);

        // Pale Moon behind haze
        const moonGlow = ctx.createRadialGradient(W / 2, 110, 18, W / 2, 110, 120);
        moonGlow.addColorStop(0, 'rgba(226, 232, 240, 0.25)');
        moonGlow.addColorStop(1, 'rgba(226, 232, 240, 0)');
        ctx.fillStyle = moonGlow;
        ctx.fillRect(W / 2 - 120, 0, 240, 230);

        ctx.fillStyle = 'rgba(241, 245, 249, 0.78)';
        ctx.beginPath(); ctx.arc(W / 2, 110, 32, 0, Math.PI * 2); ctx.fill();

        // City Skyline + Lit Windows
        for (const b of buildings) {
            ctx.fillStyle = '#0b1120';
            ctx.fillRect(b.x, FLOOR_Y - b.h, b.w, b.h);
            for (const w of b.wins) {
                ctx.fillStyle = w.warm ? 'rgba(253, 224, 71, 0.35)' : 'rgba(125, 211, 252, 0.28)';
                ctx.fillRect(b.x + 8 + w.c * 12, FLOOR_Y - b.h + 12 + w.r * 13, 6, 8);
            }
        }

        // Rooftop steel guard railing
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, FLOOR_Y - 26); ctx.lineTo(W, FLOOR_Y - 26);
        for (let rx = 20; rx < W; rx += 55) {
            ctx.moveTo(rx, FLOOR_Y - 26); ctx.lineTo(rx, FLOOR_Y);
        }
        ctx.stroke();

        // Wet Concrete Rooftop Floor
        const floorGrad = ctx.createLinearGradient(0, FLOOR_Y, 0, H);
        floorGrad.addColorStop(0, '#1e293b');
        floorGrad.addColorStop(0.25, '#0f172a');
        floorGrad.addColorStop(1, '#020617');
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, FLOOR_Y, W, H - FLOOR_Y);

        // Rooftop concrete slab seams
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.lineWidth = 1;
        for (let x = -150; x <= W + 150; x += 90) {
            ctx.beginPath();
            ctx.moveTo(W / 2 + (x - W / 2) * 0.5, FLOOR_Y);
            ctx.lineTo(x, H);
            ctx.stroke();
        }
    }

    function drawMartialArtist(f, isReflection = false) {
        const cx = f.x + f.w / 2;
        const dir = f.facingRight ? 1 : -1;
        const recoil = f.stunTimer > 0 ? -dir * 0.16 : 0;
        const breathe = f.grounded && Math.abs(f.vx) < 0.5 ? Math.sin(frameCount * 0.1) * 1.5 : 0;
        const stride = f.grounded && Math.abs(f.vx) > 0.6 ? Math.sin(frameCount * 0.35) * 9 : 0;

        ctx.save();
        if (isReflection) {
            ctx.translate(0, FLOOR_Y * 2);
            ctx.scale(1, -0.55);
            ctx.translate(0, FLOOR_Y * 0.45);
            ctx.globalAlpha = 0.18;
        }

        if (!isReflection) {
            const shadowScale = Math.max(0.4, 1 - (FLOOR_Y - (f.y + f.h)) / 180);
            ctx.fillStyle = 'rgba(0,0,0,0.55)';
            ctx.beginPath();
            ctx.ellipse(cx, FLOOR_Y + 4, 24 * shadowScale, 6 * shadowScale, 0, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.translate(cx, f.y + 44);
        ctx.rotate(recoil);
        ctx.translate(-cx, -(f.y + 44));

        const coat = f.hitFlash > 0 ? '#ffffff' : f.jacket;
        const skin = f.hitFlash > 0 ? '#ffffff' : '#e2b89b';

        // Telegraph warning
        if (!isReflection && f.telegraphTimer > 0) {
            ctx.strokeStyle = '#f97316';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(cx, f.y + 32, 34, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = '#f97316';
            ctx.font = 'bold 16px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('!', cx, f.y - 12);
        }

        // Flowing Headband Tails
        ctx.strokeStyle = f.trim;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - dir * 6, f.y + 12 + breathe);
        ctx.quadraticCurveTo(cx - dir * 24, f.y + 10 + Math.sin(frameCount * 0.25) * 5, cx - dir * 34, f.y + 22);
        ctx.stroke();

        // Legs (Thighs + Calves + Boots)
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 8;
        ctx.beginPath();
        // Back leg
        ctx.moveTo(cx - dir * 5, f.y + 52);
        ctx.lineTo(cx - dir * 8 - stride, f.y + 70);
        ctx.lineTo(cx - dir * 10 - stride, f.y + f.h - 2);
        // Front leg
        ctx.moveTo(cx + dir * 5, f.y + 52);
        ctx.lineTo(cx + dir * 10 + stride, f.y + 70);
        ctx.lineTo(cx + dir * 10 + stride, f.y + f.h - 2);
        ctx.stroke();

        // Boots
        ctx.fillStyle = '#334155';
        ctx.fillRect(cx - dir * 10 - stride - 4, f.y + f.h - 6, 10, 6);
        ctx.fillRect(cx + dir * 10 + stride - 4, f.y + f.h - 6, 10, 6);

        // Torso (Tactical Martial Arts Gi / Jacket)
        ctx.fillStyle = coat;
        ctx.beginPath();
        ctx.roundRect(f.x + 8, f.y + 22 + breathe, f.w - 16, 34, 6);
        ctx.fill();
        // Sash / Belt
        ctx.fillStyle = f.trim;
        ctx.fillRect(f.x + 8, f.y + 46 + breathe, f.w - 16, 4);

        // Head & Hair/Headband
        ctx.fillStyle = skin;
        ctx.beginPath(); ctx.arc(cx, f.y + 12 + breathe, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath(); ctx.arc(cx, f.y + 9 + breathe, 10.2, Math.PI, 0); ctx.fill();
        ctx.fillStyle = f.trim;
        ctx.fillRect(cx - 10, f.y + 8 + breathe, 20, 3.5);

        // Armed Front Arm + Steel Katana
        const swingAngle = f.attackTimer > 0
            ? (f.comboStep === 2 ? -0.9 + (12 - f.attackTimer) * 0.16 : 0.8 - (12 - f.attackTimer) * 0.16)
            : (f.blocking ? -0.9 : 0.25);

        ctx.save();
        ctx.translate(cx + dir * 6, f.y + 28 + breathe);
        ctx.rotate(dir * swingAngle);
        // Forearm
        ctx.strokeStyle = coat;
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(dir * 16, 4); ctx.stroke();
        // Hand
        ctx.fillStyle = skin;
        ctx.beginPath(); ctx.arc(dir * 17, 4, 3.5, 0, Math.PI * 2); ctx.fill();
        // Katana Blade
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 2.8;
        ctx.beginPath(); ctx.moveTo(dir * 17, 4); ctx.lineTo(dir * 46, -12); ctx.stroke();
        ctx.restore();

        // Slash Motion Arc
        if (!isReflection && f.attackTimer > 0) {
            ctx.save();
            ctx.translate(cx + dir * 16, f.y + 34);
            ctx.strokeStyle = f.comboStep === 3 ? 'rgba(253, 224, 71, 0.85)' : 'rgba(241, 245, 249, 0.78)';
            ctx.lineWidth = f.comboStep === 3 ? 5 : 3;
            ctx.beginPath();
            const rad = f.comboStep === 3 ? 52 : 42;
            if (dir > 0) ctx.arc(0, 0, rad, -0.85, 0.85);
            else ctx.arc(0, 0, rad, Math.PI - 0.85, Math.PI + 0.85);
            ctx.stroke();
            ctx.restore();
        }

        // Guard Barrier
        if (!isReflection && f.blocking) {
            ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
            ctx.fillStyle = 'rgba(253, 224, 71, 0.14)';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(cx + dir * 10, f.y + 38, 35, -Math.PI / 2, Math.PI / 2, dir < 0);
            ctx.fill(); ctx.stroke();
        }

        ctx.restore();
    }

    function drawHUD() {
        ctx.fillStyle = 'rgba(9, 13, 22, 0.72)';
        ctx.fillRect(20, 18, 310, 22);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(20, 18, 3.1 * p1.hp, 22);
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.strokeRect(20, 18, 310, 22);

        ctx.fillStyle = 'rgba(9, 13, 22, 0.72)';
        ctx.fillRect(20, 44, 210, 8);
        ctx.fillStyle = p1.energy >= 40 ? '#fde047' : '#38bdf8';
        ctx.fillRect(20, 44, 2.1 * p1.energy, 8);

        ctx.fillStyle = 'rgba(9, 13, 22, 0.72)';
        ctx.fillRect(W - 330, 18, 310, 22);
        ctx.fillStyle = '#fb7185';
        const aiHpW = 3.1 * ai.hp;
        ctx.fillRect(W - 20 - aiHpW, 18, aiHpW, 22);
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.strokeRect(W - 330, 18, 310, 22);

        ctx.fillStyle = 'rgba(9, 13, 22, 0.72)';
        ctx.fillRect(W - 230, 44, 210, 8);
        ctx.fillStyle = '#fb7185';
        const aiEnW = 2.1 * ai.energy;
        ctx.fillRect(W - 20 - aiEnW, 44, aiEnW, 8);

        ctx.font = 'bold 12px Inter, sans-serif';
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'left';
        ctx.fillText(`YOU  (${'●'.repeat(p1RoundWins)}${'○'.repeat(2 - p1RoundWins)})`, 22, 68);
        ctx.textAlign = 'right';
        ctx.fillText(`(${'●'.repeat(aiRoundWins)}${'○'.repeat(2 - aiRoundWins)})  SHADOW RONIN`, W - 22, 68);

        ctx.textAlign = 'center';
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '900 16px Outfit, sans-serif';
        ctx.fillText(`R${round}`, W / 2, 34);
        ctx.font = 'bold 11px Inter, sans-serif';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`SCORE ${score}`, W / 2, 52);

        if (p1Combo >= 2) {
            ctx.textAlign = 'left';
            ctx.fillStyle = '#fde047';
            ctx.font = '900 20px Outfit, sans-serif';
            ctx.fillText(`${p1Combo} HIT COMBO!`, 24, 105);
        }
    }

    function draw() {
        ctx.save();
        if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

        drawBackground();

        // Wet floor reflections
        drawMartialArtist(p1, true);
        drawMartialArtist(ai, true);

        // Rain puddle ripples
        for (const rp of ripples) {
            ctx.strokeStyle = `rgba(186, 230, 253, ${rp.life * 0.4})`;
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.ellipse(rp.x, rp.y, rp.r * 2.2, rp.r * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
        }

        // Dash Afterimages
        for (const a of afterimages) {
            ctx.globalAlpha = a.life * 0.35;
            ctx.fillStyle = a.color;
            ctx.beginPath(); ctx.roundRect(a.x + 8, a.y + 18, a.w - 16, 54, 6); ctx.fill();
        }
        ctx.globalAlpha = 1;

        drawMartialArtist(p1, false);
        drawMartialArtist(ai, false);

        // Projectiles
        for (const pr of projectiles) {
            ctx.save();
            ctx.shadowBlur = 16; ctx.shadowColor = pr.color;
            ctx.fillStyle = '#fff';
            ctx.beginPath(); ctx.roundRect(pr.x, pr.y, pr.w, pr.h, 8); ctx.fill();
            ctx.strokeStyle = pr.color; ctx.lineWidth = 3; ctx.stroke();
            ctx.restore();
        }

        // Falling Rain
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const r of raindrops) {
            ctx.moveTo(r.x, r.y);
            ctx.lineTo(r.x - 2.5, r.y + r.len);
        }
        ctx.stroke();

        // Particles & Floating Texts
        for (const pt of particles) {
            ctx.globalAlpha = Math.max(0, pt.life);
            ctx.fillStyle = pt.color;
            ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
        }
        ctx.globalAlpha = 1;

        for (const ft of floatingTexts) {
            ctx.globalAlpha = Math.max(0, ft.life);
            ctx.fillStyle = ft.color;
            ctx.font = `900 ${ft.size}px Inter, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(ft.text, ft.x, ft.y);
        }
        ctx.globalAlpha = 1;

        drawHUD();

        ctx.textAlign = 'center';
        if (roundState === 'intro') {
            ctx.fillStyle = '#fde047';
            ctx.font = '900 44px Outfit, sans-serif';
            ctx.fillText(stateTimer > 22 ? `ROUND ${round}` : 'FIGHT!', W / 2, H / 2 - 10);
        } else if (roundState === 'ko') {
            ctx.fillStyle = '#fb7185';
            ctx.font = '900 52px Outfit, sans-serif';
            ctx.fillText('K.O.!', W / 2, H / 2 - 10);
        } else if (roundState === 'matchover') {
            ctx.fillStyle = 'rgba(9, 13, 22, 0.86)';
            ctx.fillRect(0, 0, W, H);
            const won = p1RoundWins >= 2;
            ctx.fillStyle = won ? '#38bdf8' : '#fb7185';
            ctx.font = '900 44px Outfit, sans-serif';
            ctx.fillText(won ? 'VICTORY!' : 'DEFEATED!', W / 2, 155);
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText(`Rounds: ${p1RoundWins} - ${aiRoundWins}   |   Max Combo: ${maxCombo}   |   Score: ${score}`, W / 2, 205);
            if (newRecord) {
                ctx.fillStyle = '#fde047';
                ctx.font = 'bold 16px Inter, sans-serif';
                ctx.fillText('🏆 NEW HIGH SCORE!', W / 2, 240);
            }
            ctx.fillStyle = '#94a3b8';
            ctx.font = 'bold 16px Inter, sans-serif';
            ctx.fillText('Press SPACE / R or Click for Rematch', W / 2, 292);
        }

        if (utils.paused && roundState !== 'matchover') {
            ctx.fillStyle = 'rgba(9, 13, 22, 0.72)';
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

    startMatch();

    function loop() {
        update();
        draw();
        window.currentGameLoop = requestAnimationFrame(loop);
    }
    loop();
};
