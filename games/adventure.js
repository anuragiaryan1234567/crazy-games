window.initAdventureGame = () => {
    const canvas = document.getElementById('adventureCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const utils = window.gameUtils;

    const W = canvas.width;
    const H = canvas.height;
    const HUD_H = 40;
    const tileSize = 40;
    const cols = Math.floor(W / tileSize);
    const rows = Math.floor((H - HUD_H) / tileSize);

    // Pre-bake cobblestone floor texture (80x80 tileable)
    const floorTex = document.createElement('canvas');
    floorTex.width = 80; floorTex.height = 80;
    const fctx = floorTex.getContext('2d');
    fctx.fillStyle = '#1c1917';
    fctx.fillRect(0, 0, 80, 80);
    const stones = [
        [2, 2, 36, 17], [41, 2, 37, 17],
        [2, 22, 18, 17], [23, 22, 35, 17], [61, 22, 17, 17],
        [2, 42, 37, 17], [42, 42, 36, 17],
        [2, 62, 22, 16], [27, 62, 32, 16], [62, 62, 16, 16]
    ];
    for (const [sx, sy, sw, sh] of stones) {
        const shade = 34 + Math.floor(Math.random() * 14);
        fctx.fillStyle = `rgb(${shade}, ${shade - 3}, ${shade - 5})`;
        fctx.fillRect(sx, sy, sw, sh);
        fctx.fillStyle = 'rgba(255,255,255,0.04)';
        fctx.fillRect(sx, sy, sw, 2);
        fctx.fillStyle = 'rgba(0,0,0,0.22)';
        fctx.fillRect(sx, sy + sh - 2, sw, 2);
    }
    const floorPattern = ctx.createPattern(floorTex, 'repeat');

    // Offscreen lighting canvas for realistic torchlight vignette
    const lightCanvas = document.createElement('canvas');
    lightCanvas.width = W;
    lightCanvas.height = H - HUD_H;
    const lctx = lightCanvas.getContext('2d');

    let floor = 1;
    let score = 0;
    let lives = 3;
    let newRecord = false;
    let isGameOver = false;
    let map = [];
    let wallVariants = [];
    let coins = [];
    let enemies = [];
    let powerups = [];
    let particles = [];
    let floatingTexts = [];
    let portal = null;
    let targetCoins = 0;
    let shake = 0;
    let frameCount = 0;

    const player = {
        x: 1, y: 1, rx: 1, ry: 1,
        dirX: 1, dirY: 0,
        lastMove: 0,
        walkPhase: 0,
        invulnTimer: 0,
        speedTimer: 0,
        shieldTimer: 0,
        magnetTimer: 0
    };

    const keys = {};

    function spawnParticles(px, py, color, count = 12) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = 1 + Math.random() * 3.2;
            particles.push({
                x: px, y: py,
                vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                life: 1, decay: 0.03 + Math.random() * 0.03,
                size: 2 + Math.random() * 2.5, color
            });
        }
    }

    function addText(px, py, text, color = '#fff') {
        floatingTexts.push({ x: px, y: py, text, color, life: 1 });
    }

    function generateMap() {
        for (let attempt = 0; attempt < 15; attempt++) {
            map = [];
            wallVariants = [];
            for (let r = 0; r < rows; r++) {
                map[r] = [];
                wallVariants[r] = [];
                for (let c = 0; c < cols; c++) {
                    wallVariants[r][c] = Math.random();
                    if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) map[r][c] = 1;
                    else map[r][c] = Math.random() < 0.22 ? 1 : 0;
                }
            }
            map[1][1] = 0; map[1][2] = 0; map[2][1] = 0;

            const visited = Array.from({ length: rows }, () => Array(cols).fill(false));
            const queue = [[1, 1]];
            visited[1][1] = true;
            let openCount = 0;
            while (queue.length > 0) {
                const [cx, cy] = queue.shift();
                openCount++;
                for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
                    const nx = cx + dx, ny = cy + dy;
                    if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && !visited[ny][nx] && map[ny][nx] === 0) {
                        visited[ny][nx] = true;
                        queue.push([nx, ny]);
                    }
                }
            }
            for (let r = 1; r < rows - 1; r++) {
                for (let c = 1; c < cols - 1; c++) {
                    if (map[r][c] === 0 && !visited[r][c]) map[r][c] = 1;
                }
            }
            if (openCount >= 115) break;
        }
    }

    function getRandomOpenTile(minDist = 0, occupied = null) {
        const candidates = [];
        for (let r = 1; r < rows - 1; r++) {
            for (let c = 1; c < cols - 1; c++) {
                if (map[r][c] !== 0) continue;
                if (Math.abs(c - player.x) + Math.abs(r - player.y) < minDist) continue;
                if (occupied && occupied(c, r)) continue;
                candidates.push({ x: c, y: r });
            }
        }
        return candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : { x: cols - 2, y: rows - 2 };
    }

    function setupFloor(floorNum) {
        floor = floorNum;
        player.x = 1; player.y = 1; player.rx = 1; player.ry = 1;
        player.invulnTimer = 45;
        portal = null; coins = []; enemies = []; powerups = [];
        targetCoins = Math.min(20, 7 + floor * 2);

        generateMap();

        for (let i = 0; i < targetCoins; i++) {
            const t = getRandomOpenTile(2, (x, y) => coins.some(c => c.x === x && c.y === y));
            coins.push({ x: t.x, y: t.y, bob: Math.random() * Math.PI * 2 });
        }

        const enemyCount = Math.min(9, 2 + floor);
        for (let i = 0; i < enemyCount; i++) {
            const t = getRandomOpenTile(5, (x, y) => enemies.some(e => e.x === x && e.y === y));
            const isChaser = floor >= 2 && i % 3 === 1;
            enemies.push({
                x: t.x, y: t.y, rx: t.x, ry: t.y,
                dx: 0, dy: 0, timer: Math.floor(Math.random() * 20),
                type: isChaser ? 'skull' : 'slime',
                moveDelay: isChaser ? Math.max(16, 30 - floor * 2) : Math.max(18, 32 - floor * 2)
            });
        }

        spawnPowerup();
        if (floor >= 2) spawnPowerup();
    }

    function spawnPowerup() {
        const types = [
            { type: 'SPEED', color: '#38bdf8', label: '⚡' },
            { type: 'SHIELD', color: '#facc15', label: '🛡' },
            { type: 'MAGNET', color: '#e879f9', label: '🧲' },
            { type: 'HEART', color: '#fb7185', label: '♥' }
        ];
        const pick = types[Math.floor(Math.random() * types.length)];
        const t = getRandomOpenTile(3, (x, y) =>
            coins.some(c => c.x === x && c.y === y) || powerups.some(p => p.x === x && p.y === y)
        );
        powerups.push({ x: t.x, y: t.y, bob: Math.random() * 6, ...pick });
    }

    function resetGame() {
        score = 0; lives = 3; newRecord = false; isGameOver = false;
        player.speedTimer = 0; player.shieldTimer = 0; player.magnetTimer = 0;
        particles = []; floatingTexts = [];
        setupFloor(1);
    }

    const onKeyDown = (e) => {
        keys[e.key] = true;
        if (isGameOver && (e.code === 'Space' || e.key === 'r' || e.key === 'R' || e.key === 'Enter')) resetGame();
        else if (!isGameOver && (e.key === 'r' || e.key === 'R')) resetGame();
    };
    const onKeyUp = (e) => { keys[e.key] = false; };
    const onClick = () => { if (isGameOver) resetGame(); };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('click', onClick);

    utils.registerCleanup(() => {
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('keyup', onKeyUp);
        canvas.removeEventListener('click', onClick);
    });

    function tileCenter(tx, ty) {
        return { px: tx * tileSize + tileSize / 2, py: HUD_H + ty * tileSize + tileSize / 2 };
    }

    function movePlayer() {
        const now = performance.now();
        const delay = player.speedTimer > 0 ? 78 : 118;
        if (now - player.lastMove < delay) return;

        let dx = 0, dy = 0;
        if (keys['ArrowUp'] || keys['w'] || keys['W']) dy = -1;
        else if (keys['ArrowDown'] || keys['s'] || keys['S']) dy = 1;
        else if (keys['ArrowLeft'] || keys['a'] || keys['A']) dx = -1;
        else if (keys['ArrowRight'] || keys['d'] || keys['D']) dx = 1;

        if (dx !== 0 || dy !== 0) {
            player.dirX = dx; player.dirY = dy;
            const nx = player.x + dx, ny = player.y + dy;
            if (ny >= 0 && ny < rows && nx >= 0 && nx < cols && map[ny][nx] === 0) {
                player.x = nx; player.y = ny;
                player.lastMove = now;
                player.walkPhase += 1;
            }
        }
    }

    function update() {
        if (utils.paused || isGameOver) return;
        frameCount++;

        if (shake > 0) shake *= 0.85;
        if (shake < 0.2) shake = 0;

        if (player.invulnTimer > 0) player.invulnTimer--;
        if (player.speedTimer > 0) player.speedTimer--;
        if (player.shieldTimer > 0) player.shieldTimer--;
        if (player.magnetTimer > 0) player.magnetTimer--;

        movePlayer();
        player.rx += (player.x - player.rx) * 0.35;
        player.ry += (player.y - player.ry) * 0.35;

        // Subtle torch ember particle from player
        if (frameCount % 6 === 0) {
            const pPos = tileCenter(player.rx, player.ry);
            particles.push({
                x: pPos.px + player.dirX * 10 + (Math.random() * 4 - 2),
                y: pPos.py + player.dirY * 10 - 6,
                vx: (Math.random() - 0.5) * 0.5,
                vy: -0.8 - Math.random() * 0.8,
                life: 0.9, decay: 0.04, size: 2, color: '#fb923c'
            });
        }

        for (let i = coins.length - 1; i >= 0; i--) {
            const c = coins[i];
            c.bob += 0.08;
            const dist = Math.hypot(c.x - player.x, c.y - player.y);
            if (player.magnetTimer > 0 && dist <= 3.5 && dist > 0 && frameCount % 8 === 0) {
                const sx = Math.sign(player.x - c.x), sy = Math.sign(player.y - c.y);
                if (sx !== 0 && map[c.y][c.x + sx] === 0) c.x += sx;
                else if (sy !== 0 && map[c.y + sy][c.x] === 0) c.y += sy;
            }
            if (c.x === player.x && c.y === player.y) {
                const pts = 10 + (floor - 1) * 5;
                score += pts;
                const pos = tileCenter(c.x, c.y);
                spawnParticles(pos.px, pos.py, '#fbbf24', 10);
                addText(pos.px, pos.py - 10, `+${pts}`, '#fde047');
                utils.sfx.play('coin');
                coins.splice(i, 1);

                if (coins.length === 0 && !portal) {
                    const ptTile = getRandomOpenTile(5);
                    portal = { x: ptTile.x, y: ptTile.y, pulse: 0 };
                    const pPos = tileCenter(portal.x, portal.y);
                    spawnParticles(pPos.px, pPos.py, '#38bdf8', 22);
                    addText(pPos.px, pPos.py - 14, 'PORTAL OPEN!', '#38bdf8');
                    utils.sfx.play('portal');
                }
            }
        }

        for (let i = powerups.length - 1; i >= 0; i--) {
            const pu = powerups[i];
            pu.bob += 0.08;
            if (pu.x === player.x && pu.y === player.y) {
                const pos = tileCenter(pu.x, pu.y);
                utils.sfx.play('powerup');
                spawnParticles(pos.px, pos.py, pu.color, 15);
                if (pu.type === 'SPEED') { player.speedTimer = 360; addText(pos.px, pos.py - 10, 'SPEED!', pu.color); }
                else if (pu.type === 'SHIELD') { player.shieldTimer = 360; addText(pos.px, pos.py - 10, 'SHIELD!', pu.color); }
                else if (pu.type === 'MAGNET') { player.magnetTimer = 420; addText(pos.px, pos.py - 10, 'MAGNET!', pu.color); }
                else if (pu.type === 'HEART') {
                    if (lives < 3) { lives++; addText(pos.px, pos.py - 10, '+1 HEART!', pu.color); }
                    else { score += 50; addText(pos.px, pos.py - 10, '+50!', '#fde047'); }
                }
                powerups.splice(i, 1);
            }
        }

        if (portal) {
            portal.pulse += 0.1;
            if (player.x === portal.x && player.y === portal.y) {
                const clearBonus = 100 + floor * 50;
                score += clearBonus;
                utils.sfx.play('win');
                addText(W / 2, H / 2, `FLOOR ${floor} CLEARED! +${clearBonus}`, '#38bdf8');
                setupFloor(floor + 1);
                return;
            }
        }

        for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            e.timer++;
            if (e.timer >= e.moveDelay) {
                e.timer = 0;
                const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
                const valid = dirs.filter(([dx, dy]) => map[e.y + dy] && map[e.y + dy][e.x + dx] === 0);
                if (valid.length > 0) {
                    let chosen;
                    const distToPlayer = Math.abs(e.x - player.x) + Math.abs(e.y - player.y);
                    if (e.type === 'skull' && distToPlayer <= 8) {
                        valid.sort((a, b) =>
                            (Math.abs(e.x + a[0] - player.x) + Math.abs(e.y + a[1] - player.y)) -
                            (Math.abs(e.x + b[0] - player.x) + Math.abs(e.y + b[1] - player.y))
                        );
                        chosen = Math.random() < 0.8 ? valid[0] : valid[Math.floor(Math.random() * valid.length)];
                    } else {
                        const nonRev = valid.filter(([dx, dy]) => !(dx === -e.dx && dy === -e.dy));
                        const pool = nonRev.length ? nonRev : valid;
                        chosen = pool[Math.floor(Math.random() * pool.length)];
                    }
                    e.dx = chosen[0]; e.dy = chosen[1];
                    e.x += e.dx; e.y += e.dy;
                }
            }
            e.rx += (e.x - e.rx) * 0.25;
            e.ry += (e.y - e.ry) * 0.25;

            if (e.x === player.x && e.y === player.y) {
                const pos = tileCenter(player.x, player.y);
                if (player.shieldTimer > 0) {
                    score += 75; shake = 6; utils.sfx.play('heavy');
                    spawnParticles(pos.px, pos.py, '#facc15', 18);
                    addText(pos.px, pos.py - 10, 'SMASH +75!', '#facc15');
                    enemies.splice(i, 1);
                } else if (player.invulnTimer <= 0) {
                    lives--; shake = 12; player.invulnTimer = 90;
                    utils.sfx.play('hurt');
                    spawnParticles(pos.px, pos.py, '#ef4444', 20);
                    addText(pos.px, pos.py - 12, '-1 HEART!', '#fb7185');
                    if (lives <= 0) {
                        isGameOver = true;
                        newRecord = utils.highScore.set('adventure', score);
                        utils.sfx.play('gameover');
                    }
                }
            }
        }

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
    }

    function drawStoneWall(tx, ty, variant) {
        // Drop shadow onto floor below
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(tx + 3, ty + tileSize, tileSize - 2, 7);

        // 3D Stone block base
        ctx.fillStyle = '#292524';
        ctx.fillRect(tx, ty, tileSize, tileSize);

        // Top stone cap (lighter bevel)
        ctx.fillStyle = '#44403c';
        ctx.fillRect(tx + 2, ty + 2, tileSize - 4, tileSize - 10);

        // Brick mortar seams
        ctx.strokeStyle = '#1c1917';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tx + 2, ty + 16); ctx.lineTo(tx + tileSize - 2, ty + 16);
        ctx.moveTo(tx + 20, ty + 2); ctx.lineTo(tx + 20, ty + 16);
        ctx.moveTo(tx + 12, ty + 16); ctx.lineTo(tx + 12, ty + tileSize - 8);
        ctx.stroke();

        // Top highlight edge
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(tx + 2, ty + 2, tileSize - 4, 2);

        // Subtle moss patch on some walls
        if (variant > 0.76) {
            ctx.fillStyle = 'rgba(34, 197, 94, 0.25)';
            ctx.beginPath();
            ctx.arc(tx + 10, ty + 10, 5, 0, Math.PI * 2);
            ctx.arc(tx + 15, ty + 12, 4, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    function drawKnight(px, py) {
        ctx.save();
        // Ground shadow
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.beginPath();
        ctx.ellipse(px, py + 13, 12, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        if (player.shieldTimer > 0) {
            ctx.strokeStyle = '#facc15';
            ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.arc(px, py, 20, 0, Math.PI * 2); ctx.stroke();
        }
        if (player.magnetTimer > 0) {
            ctx.strokeStyle = 'rgba(232, 121, 249, 0.5)';
            ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.arc(px, py, 24 + Math.sin(frameCount * 0.2) * 3, 0, Math.PI * 2); ctx.stroke();
        }

        // Cloak / Cape
        ctx.fillStyle = '#1e3a8a';
        ctx.beginPath();
        ctx.ellipse(px - player.dirX * 5, py - player.dirY * 4 + 2, 12, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        // Steel Armor Pauldrons
        const armGrad = ctx.createLinearGradient(px - 12, py - 12, px + 12, py + 12);
        armGrad.addColorStop(0, '#e2e8f0');
        armGrad.addColorStop(0.5, '#94a3b8');
        armGrad.addColorStop(1, '#475569');
        ctx.fillStyle = armGrad;
        ctx.beginPath();
        ctx.roundRect(px - 12, py - 8, 24, 18, 8);
        ctx.fill();

        // Helmet
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.arc(px, py - 2, 9, 0, Math.PI * 2);
        ctx.fill();

        // Helmet Visor slit
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(px - 5 + player.dirX * 3, py - 4 + player.dirY * 3, 10, 4);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(px - 3 + player.dirX * 3, py - 3 + player.dirY * 3, 6, 2);

        // Held Torch & Flickering Flame
        const tx = px + player.dirX * 11 + (player.dirX === 0 ? 11 : 0);
        const ty = py + player.dirY * 11 - 2;
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(px + 4, py + 2); ctx.lineTo(tx, ty); ctx.stroke();

        const flicker = Math.sin(frameCount * 0.4) * 1.5;
        ctx.fillStyle = '#f97316';
        ctx.beginPath(); ctx.arc(tx, ty - 2, 4.5 + flicker * 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath(); ctx.arc(tx, ty - 2, 2.2, 0, Math.PI * 2); ctx.fill();

        ctx.restore();
    }

    function drawMonster(e) {
        const ex = e.rx * tileSize + tileSize / 2;
        const ey = HUD_H + e.ry * tileSize + tileSize / 2;
        ctx.save();

        // Ground shadow
        ctx.fillStyle = 'rgba(0,0,0,0.48)';
        ctx.beginPath();
        ctx.ellipse(ex, ey + 13, 12, 5, 0, 0, Math.PI * 2);
        ctx.fill();

        if (e.type === 'skull') {
            // Shaded Bone Skull
            const skGrad = ctx.createRadialGradient(ex - 3, ey - 5, 2, ex, ey, 14);
            skGrad.addColorStop(0, '#f5f5f4');
            skGrad.addColorStop(0.7, '#d6d3d1');
            skGrad.addColorStop(1, '#78716c');
            ctx.fillStyle = skGrad;
            ctx.beginPath(); ctx.arc(ex, ey - 2, 12, 0, Math.PI * 2); ctx.fill();
            ctx.fillRect(ex - 6, ey + 5, 12, 7);

            // Teeth
            ctx.fillStyle = '#1c1917';
            ctx.fillRect(ex - 4, ey + 9, 2, 3);
            ctx.fillRect(ex - 1, ey + 9, 2, 3);
            ctx.fillRect(ex + 2, ey + 9, 2, 3);

            // Glowing red eye sockets
            ctx.fillStyle = '#1c1917';
            ctx.beginPath();
            ctx.arc(ex - 4, ey - 3, 3.2, 0, Math.PI * 2);
            ctx.arc(ex + 4, ey - 3, 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ef4444';
            ctx.beginPath();
            ctx.arc(ex - 4, ey - 3, 1.6, 0, Math.PI * 2);
            ctx.arc(ex + 4, ey - 3, 1.6, 0, Math.PI * 2);
            ctx.fill();
        } else {
            // Translucent Gelatinous Slime
            const squish = Math.sin(frameCount * 0.14) * 2;
            const slGrad = ctx.createRadialGradient(ex - 4, ey - 6, 2, ex, ey, 15);
            slGrad.addColorStop(0, 'rgba(192, 132, 252, 0.95)');
            slGrad.addColorStop(0.7, 'rgba(147, 51, 234, 0.85)');
            slGrad.addColorStop(1, 'rgba(88, 28, 135, 0.9)');
            ctx.fillStyle = slGrad;
            ctx.beginPath();
            ctx.roundRect(ex - 13 - squish / 2, ey - 10 + squish / 2, 26 + squish, 23 - squish, 10);
            ctx.fill();

            // Specular glossy highlight
            ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
            ctx.beginPath();
            ctx.ellipse(ex - 5, ey - 6, 4, 2, -0.4, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#fef08a';
            ctx.fillRect(ex - 5, ey - 1, 3, 4);
            ctx.fillRect(ex + 2, ey - 1, 3, 4);
        }
        ctx.restore();
    }

    function draw() {
        ctx.save();
        if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

        // Textured stone floor
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(0, 0, W, H);
        ctx.save();
        ctx.translate(0, HUD_H);
        ctx.fillStyle = floorPattern || '#1c1917';
        ctx.fillRect(0, 0, W, H - HUD_H);
        ctx.restore();

        // Walls
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                if (map[r][c] === 1) {
                    drawStoneWall(c * tileSize, HUD_H + r * tileSize, wallVariants[r][c]);
                }
            }
        }

        // Portal
        if (portal) {
            const pos = tileCenter(portal.x, portal.y);
            ctx.save();
            ctx.translate(pos.px, pos.py);
            ctx.rotate(portal.pulse);
            ctx.shadowBlur = 20;
            ctx.shadowColor = '#38bdf8';
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(0, 0, 14 + Math.sin(portal.pulse * 2) * 2, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = 'rgba(56, 189, 248, 0.5)';
            ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }

        // Metallic Gold Coins
        for (const c of coins) {
            const pos = tileCenter(c.x, c.y);
            const yOff = Math.sin(c.bob) * 2.5;
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            ctx.beginPath(); ctx.ellipse(pos.px, pos.py + 10, 7, 3, 0, 0, Math.PI * 2); ctx.fill();

            const cg = ctx.createRadialGradient(pos.px - 3, pos.py + yOff - 3, 1, pos.px, pos.py + yOff, 9);
            cg.addColorStop(0, '#fef9c3');
            cg.addColorStop(0.5, '#f59e0b');
            cg.addColorStop(1, '#92400e');
            ctx.fillStyle = cg;
            ctx.beginPath(); ctx.arc(pos.px, pos.py + yOff, 9, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 1;
            ctx.stroke();
        }

        // Powerups
        for (const pu of powerups) {
            const pos = tileCenter(pu.x, pu.y);
            const yOff = Math.sin(pu.bob) * 2.5;
            ctx.save();
            ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
            ctx.strokeStyle = pu.color;
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(pos.px, pos.py + yOff, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.font = '13px sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillStyle = '#fff';
            ctx.fillText(pu.label, pos.px, pos.py + yOff + 1);
            ctx.restore();
        }

        // Monsters
        for (const e of enemies) drawMonster(e);

        // Player
        const pPos = tileCenter(player.rx, player.ry);
        if (player.invulnTimer === 0 || Math.floor(player.invulnTimer / 4) % 2 === 0) {
            drawKnight(pPos.px, pPos.py);
        }

        // Torchlight Vignette Overlay (warm glow around player, moody shadows at distance)
        lctx.clearRect(0, 0, lightCanvas.width, lightCanvas.height);
        lctx.fillStyle = 'rgba(6, 5, 10, 0.62)';
        lctx.fillRect(0, 0, lightCanvas.width, lightCanvas.height);
        lctx.globalCompositeOperation = 'destination-out';
        const flickerR = 175 + Math.sin(frameCount * 0.25) * 8;
        const torchHole = lctx.createRadialGradient(pPos.px, pPos.py - HUD_H, 28, pPos.px, pPos.py - HUD_H, flickerR);
        torchHole.addColorStop(0, 'rgba(0,0,0,1)');
        torchHole.addColorStop(0.65, 'rgba(0,0,0,0.55)');
        torchHole.addColorStop(1, 'rgba(0,0,0,0)');
        lctx.fillStyle = torchHole;
        lctx.beginPath(); lctx.arc(pPos.px, pPos.py - HUD_H, flickerR, 0, Math.PI * 2); lctx.fill();

        if (portal) {
            const ptPos = tileCenter(portal.x, portal.y);
            const pHole = lctx.createRadialGradient(ptPos.px, ptPos.py - HUD_H, 10, ptPos.px, ptPos.py - HUD_H, 80);
            pHole.addColorStop(0, 'rgba(0,0,0,0.9)');
            pHole.addColorStop(1, 'rgba(0,0,0,0)');
            lctx.fillStyle = pHole;
            lctx.beginPath(); lctx.arc(ptPos.px, ptPos.py - HUD_H, 80, 0, Math.PI * 2); lctx.fill();
        }
        lctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(lightCanvas, 0, HUD_H);

        // Warm amber torch tint around player
        const warm = ctx.createRadialGradient(pPos.px, pPos.py, 6, pPos.px, pPos.py, 150);
        warm.addColorStop(0, 'rgba(251, 146, 60, 0.16)');
        warm.addColorStop(1, 'rgba(251, 146, 60, 0)');
        ctx.fillStyle = warm;
        ctx.fillRect(0, HUD_H, W, H - HUD_H);

        // Particles & Texts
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
        ctx.fillStyle = '#0c0a09';
        ctx.fillRect(0, 0, W, HUD_H);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
        ctx.beginPath(); ctx.moveTo(0, HUD_H); ctx.lineTo(W, HUD_H); ctx.stroke();

        ctx.textAlign = 'left';
        ctx.font = 'bold 14px Inter, sans-serif';
        ctx.fillStyle = '#f59e0b';
        ctx.fillText(`FLOOR ${floor}`, 14, 25);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(`SCORE: ${score}`, 110, 25);
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`BEST: ${utils.highScore.get('adventure')}`, 230, 25);
        ctx.fillStyle = portal ? '#38bdf8' : '#fde047';
        ctx.fillText(portal ? 'PORTAL OPEN!' : `COINS LEFT: ${coins.length}`, 355, 25);

        let buffX = 515;
        ctx.font = 'bold 12px Inter, sans-serif';
        if (player.speedTimer > 0) { ctx.fillStyle = '#38bdf8'; ctx.fillText(`⚡${Math.ceil(player.speedTimer / 60)}s`, buffX, 25); buffX += 42; }
        if (player.shieldTimer > 0) { ctx.fillStyle = '#facc15'; ctx.fillText(`🛡${Math.ceil(player.shieldTimer / 60)}s`, buffX, 25); buffX += 42; }
        if (player.magnetTimer > 0) { ctx.fillStyle = '#e879f9'; ctx.fillText(`🧲${Math.ceil(player.magnetTimer / 60)}s`, buffX, 25); }

        ctx.textAlign = 'right';
        ctx.font = '18px sans-serif';
        let heartsStr = '';
        for (let i = 0; i < 3; i++) heartsStr += i < lives ? '❤️' : '🖤';
        ctx.fillText(heartsStr, W - 14, 26);

        if (isGameOver) {
            ctx.fillStyle = 'rgba(12, 10, 9, 0.86)';
            ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#fb7185';
            ctx.font = '900 42px Outfit, sans-serif';
            ctx.fillText('DUNGEON FALLEN', W / 2, H / 2 - 45);
            ctx.fillStyle = '#f8fafc';
            ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText(`Reached Floor ${floor}   |   Final Score: ${score}`, W / 2, H / 2);
            if (newRecord) {
                ctx.fillStyle = '#fde047';
                ctx.font = 'bold 16px Inter, sans-serif';
                ctx.fillText('🏆 NEW HIGH SCORE!', W / 2, H / 2 + 34);
            }
            ctx.fillStyle = '#94a3b8';
            ctx.font = 'bold 15px Inter, sans-serif';
            ctx.fillText('Press SPACE / R or Click to Play Again', W / 2, H / 2 + 78);
        }

        if (utils.paused && !isGameOver) {
            ctx.fillStyle = 'rgba(12, 10, 9, 0.72)';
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
