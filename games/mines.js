window.initMinesGame = () => {
    const canvas = document.getElementById('minesCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const utils = window.gameUtils;

    const W = canvas.width; // 640
    const H = canvas.height; // 520
    const HUD_H = 40;
    const COLS = 16, ROWS = 12, CELL = 40;
    const MINES_TOTAL = 26;

    const NUM_COLORS = ['', '#38bdf8', '#4ade80', '#f43f5e', '#a855f7', '#f59e0b', '#2dd4bf', '#f8fafc', '#94a3b8'];

    let grid, firstClick, flagMode, flagsLeft, elapsed, startTime, isGameOver, won, score, newRecord, particles;

    function resetGame() {
        grid = Array.from({ length: ROWS }, () =>
            Array.from({ length: COLS }, () => ({ mine: false, adj: 0, rev: false, flag: false }))
        );
        firstClick = true;
        flagMode = false;
        flagsLeft = MINES_TOTAL;
        elapsed = 0;
        startTime = 0;
        isGameOver = false;
        won = false;
        score = 0;
        newRecord = false;
        particles = [];
    }

    function placeMines(safeR, safeC) {
        let placed = 0;
        while (placed < MINES_TOTAL) {
            const r = Math.floor(Math.random() * ROWS);
            const c = Math.floor(Math.random() * COLS);
            if (Math.abs(r - safeR) <= 1 && Math.abs(c - safeC) <= 1) continue;
            if (grid[r][c].mine) continue;
            grid[r][c].mine = true;
            placed++;
        }
        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                if (grid[r][c].mine) continue;
                let count = 0;
                for (let dr = -1; dr <= 1; dr++) {
                    for (let dc = -1; dc <= 1; dc++) {
                        const nr = r + dr, nc = c + dc;
                        if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && grid[nr][nc].mine) count++;
                    }
                }
                grid[r][c].adj = count;
            }
        }
        startTime = performance.now();
    }

    function spawnParticles(x, y, color, count = 16) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = 1 + Math.random() * 4.5;
            particles.push({
                x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                life: 1, decay: 0.025 + Math.random() * 0.03, size: 2 + Math.random() * 3.5, color
            });
        }
    }

    function revealCell(r, c) {
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return;
        const cell = grid[r][c];
        if (cell.rev || cell.flag) return;
        cell.rev = true;

        if (cell.mine) {
            isGameOver = true;
            won = false;
            utils.sfx.play('explosion');
            spawnParticles(c * CELL + CELL / 2, HUD_H + r * CELL + CELL / 2, '#f97316', 32);
            for (let rr = 0; rr < ROWS; rr++) {
                for (let cc = 0; cc < COLS; cc++) {
                    if (grid[rr][cc].mine) grid[rr][cc].rev = true;
                }
            }
            return;
        }

        if (cell.adj === 0) {
            for (let dr = -1; dr <= 1; dr++) {
                for (let dc = -1; dc <= 1; dc++) {
                    if (dr !== 0 || dc !== 0) revealCell(r + dr, c + dc);
                }
            }
        }
    }

    function checkWin() {
        let unrevealed = 0;
        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                if (!grid[r][c].rev && !grid[r][c].mine) unrevealed++;
            }
        }
        if (unrevealed === 0) {
            isGameOver = true;
            won = true;
            score = Math.max(200, 1200 - elapsed * 6);
            utils.sfx.play('win');
            newRecord = utils.highScore.set('mines', score);
        }
    }

    const onMouseDown = (e) => {
        if (utils.paused) return;
        if (isGameOver) { resetGame(); return; }

        const rect = canvas.getBoundingClientRect();
        const mx = (e.clientX - rect.left) * (W / rect.width);
        const my = (e.clientY - rect.top) * (H / rect.height);

        // Flag Mode toggle button in HUD
        if (my < HUD_H) {
            if (mx >= W - 135 && mx <= W - 10) {
                flagMode = !flagMode;
                utils.sfx.play('hit');
            }
            return;
        }

        const c = Math.floor(mx / CELL);
        const r = Math.floor((my - HUD_H) / CELL);
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return;

        const isRightClick = e.button === 2 || flagMode;
        if (isRightClick) {
            const cell = grid[r][c];
            if (!cell.rev) {
                cell.flag = !cell.flag;
                flagsLeft += cell.flag ? -1 : 1;
                utils.sfx.play('wall');
            }
            return;
        }

        if (grid[r][c].flag) return;
        if (firstClick) {
            firstClick = false;
            placeMines(r, c);
        }
        revealCell(r, c);
        if (!isGameOver) {
            utils.sfx.play('coin');
            checkWin();
        }
    };

    const onContextMenu = (e) => e.preventDefault();
    const onKeyDown = (e) => {
        if (isGameOver && (e.code === 'Space' || e.key === 'r' || e.key === 'R' || e.key === 'Enter')) resetGame();
        else if (e.key === 'f' || e.key === 'F') flagMode = !flagMode;
        else if (e.key === 'r' || e.key === 'R') resetGame();
    };

    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('keydown', onKeyDown);
    utils.registerCleanup(() => {
        canvas.removeEventListener('mousedown', onMouseDown);
        canvas.removeEventListener('contextmenu', onContextMenu);
        document.removeEventListener('keydown', onKeyDown);
    });

    function update() {
        if (utils.paused || isGameOver) return;
        if (!firstClick && startTime > 0) {
            elapsed = Math.floor((performance.now() - startTime) / 1000);
        }
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.x += p.vx; p.y += p.vy; p.life -= p.decay;
            if (p.life <= 0) particles.splice(i, 1);
        }
    }

    function draw() {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, W, H);

        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                const cell = grid[r][c];
                const x = c * CELL, y = HUD_H + r * CELL;

                if (cell.rev) {
                    ctx.fillStyle = cell.mine ? '#7f1d1d' : '#1e293b';
                    ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
                    if (cell.mine) {
                        ctx.fillStyle = '#ef4444';
                        ctx.beginPath(); ctx.arc(x + CELL / 2, y + CELL / 2, 10, 0, Math.PI * 2); ctx.fill();
                        ctx.fillStyle = '#0f172a';
                        ctx.beginPath(); ctx.arc(x + CELL / 2, y + CELL / 2, 5, 0, Math.PI * 2); ctx.fill();
                    } else if (cell.adj > 0) {
                        ctx.fillStyle = NUM_COLORS[cell.adj];
                        ctx.font = '900 18px Outfit, sans-serif';
                        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                        ctx.fillText(String(cell.adj), x + CELL / 2, y + CELL / 2 + 1);
                    }
                } else {
                    // Bevelled steel tile
                    const tg = ctx.createLinearGradient(x, y, x + CELL, y + CELL);
                    tg.addColorStop(0, '#64748b');
                    tg.addColorStop(1, '#334155');
                    ctx.fillStyle = tg;
                    ctx.fillRect(x + 1.5, y + 1.5, CELL - 3, CELL - 3);
                    ctx.fillStyle = 'rgba(255,255,255,0.22)';
                    ctx.fillRect(x + 2, y + 2, CELL - 4, 2);

                    if (cell.flag) {
                        ctx.fillStyle = '#f43f5e';
                        ctx.beginPath();
                        ctx.moveTo(x + 15, y + 10); ctx.lineTo(x + 29, y + 16); ctx.lineTo(x + 15, y + 22);
                        ctx.closePath(); ctx.fill();
                        ctx.fillStyle = '#f8fafc';
                        ctx.fillRect(x + 13, y + 9, 2.5, 22);
                    }
                }
            }
        }

        for (const pt of particles) {
            ctx.globalAlpha = Math.max(0, pt.life);
            ctx.fillStyle = pt.color;
            ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
        }
        ctx.globalAlpha = 1;

        // Top HUD
        ctx.fillStyle = '#090d16'; ctx.fillRect(0, 0, W, HUD_H);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.font = 'bold 14px Inter, sans-serif';
        ctx.fillStyle = '#f43f5e'; ctx.fillText(`🚩 MINES: ${flagsLeft}`, 14, 25);
        ctx.fillStyle = '#38bdf8'; ctx.fillText(`⏱ ${elapsed}s`, 150, 25);
        ctx.fillStyle = '#94a3b8'; ctx.fillText(`BEST: ${utils.highScore.get('mines')}`, 245, 25);

        // Flag Mode toggle button
        ctx.fillStyle = flagMode ? '#f43f5e' : 'rgba(255,255,255,0.1)';
        ctx.beginPath(); ctx.roundRect(W - 135, 7, 124, 26, 6); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = 'bold 12px Inter, sans-serif';
        ctx.fillText(flagMode ? '🚩 FLAG MODE [F]' : '⛏ DIG MODE [F]', W - 73, 24);

        if (isGameOver) {
            ctx.fillStyle = 'rgba(9, 13, 22, 0.84)'; ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center';
            ctx.fillStyle = won ? '#4ade80' : '#f43f5e';
            ctx.font = '900 40px Outfit, sans-serif';
            ctx.fillText(won ? 'FIELD CLEARED!' : 'MINE DETONATED!', W / 2, H / 2 - 40);
            ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText(won ? `Time: ${elapsed}s   |   Score: ${score}` : `Time: ${elapsed}s`, W / 2, H / 2 + 4);
            if (newRecord) {
                ctx.fillStyle = '#fde047'; ctx.font = 'bold 16px Inter, sans-serif';
                ctx.fillText('🏆 NEW HIGH SCORE!', W / 2, H / 2 + 36);
            }
            ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 15px Inter, sans-serif';
            ctx.fillText('Click or Press SPACE / R to Play Again', W / 2, H / 2 + 78);
        }
        if (utils.paused && !isGameOver) {
            ctx.fillStyle = 'rgba(9, 13, 22, 0.72)'; ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '900 36px Outfit, sans-serif';
            ctx.fillText('PAUSED', W / 2, H / 2);
        }
    }

    resetGame();
    function loop() { update(); draw(); window.currentGameLoop = requestAnimationFrame(loop); }
    loop();
};
