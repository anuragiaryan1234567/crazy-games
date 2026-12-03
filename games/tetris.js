window.initTetrisGame = () => {
    const canvas = document.getElementById('tetrisCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const utils = window.gameUtils;

    const W = canvas.width; // 520
    const H = canvas.height; // 560
    const COLS = 10, ROWS = 20, CELL = 25;
    const BOARD_X = 135, BOARD_Y = 30;

    const SHAPES = {
        I: { m: [[1, 1, 1, 1]], c: '#06b6d4', hi: '#67e8f9' },
        O: { m: [[1, 1], [1, 1]], c: '#eab308', hi: '#fef08a' },
        T: { m: [[0, 1, 0], [1, 1, 1]], c: '#9333ea', hi: '#d8b4fe' },
        S: { m: [[0, 1, 1], [1, 1, 0]], c: '#16a34a', hi: '#86efac' },
        Z: { m: [[1, 1, 0], [0, 1, 1]], c: '#dc2626', hi: '#fca5a5' },
        J: { m: [[1, 0, 0], [1, 1, 1]], c: '#2563eb', hi: '#93c5fd' },
        L: { m: [[0, 0, 1], [1, 1, 1]], c: '#ea580c', hi: '#fdba74' }
    };
    const KEYS = Object.keys(SHAPES);

    let board, current, nextKey, holdKey, canHold, score, lines, level, dropTimer, lastDrop, isGameOver, newRecord, deathDelay, particles;

    function spawnParticles(px, py, color, count = 8) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = 1 + Math.random() * 3.2;
            particles.push({
                x: px, y: py, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                life: 1, decay: 0.03 + Math.random() * 0.03, size: 2 + Math.random() * 3, color
            });
        }
    }

    function randomKey() { return KEYS[Math.floor(Math.random() * KEYS.length)]; }

    function makePiece(key) {
        const s = SHAPES[key];
        return {
            key,
            m: s.m.map(r => [...r]),
            c: s.c, hi: s.hi,
            x: Math.floor((COLS - s.m[0].length) / 2),
            y: 0
        };
    }

    function collides(piece, ox = 0, oy = 0, mat = piece.m) {
        for (let r = 0; r < mat.length; r++) {
            for (let c = 0; c < mat[r].length; c++) {
                if (!mat[r][c]) continue;
                const nx = piece.x + c + ox;
                const ny = piece.y + r + oy;
                if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
                if (ny >= 0 && board[ny][nx]) return true;
            }
        }
        return false;
    }

    function spawnNext() {
        current = makePiece(nextKey);
        nextKey = randomKey();
        canHold = true;
        if (collides(current, 0, 0)) {
            isGameOver = true;
            deathDelay = 22;
            utils.sfx.play('gameover');
            newRecord = utils.highScore.set('tetris', score);
        }
    }

    function resetGame() {
        board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
        score = 0; lines = 0; level = 1;
        dropTimer = 620;
        lastDrop = performance.now();
        isGameOver = false; newRecord = false; deathDelay = 0;
        particles = [];
        holdKey = null;
        nextKey = randomKey();
        spawnNext();
    }

    function rotateMatrix(mat) {
        const rows = mat.length, cols = mat[0].length;
        const res = Array.from({ length: cols }, () => Array(rows).fill(0));
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) res[c][rows - 1 - r] = mat[r][c];
        }
        return res;
    }

    function lockPiece() {
        for (let r = 0; r < current.m.length; r++) {
            for (let c = 0; c < current.m[r].length; c++) {
                if (current.m[r][c] && current.y + r >= 0) {
                    board[current.y + r][current.x + c] = { c: current.c, hi: current.hi };
                }
            }
        }
        utils.sfx.play('hit');

        // Line clear check
        let cleared = 0;
        for (let r = ROWS - 1; r >= 0; r--) {
            if (board[r].every(cell => cell !== null)) {
                for (let c = 0; c < COLS; c++) {
                    spawnParticles(BOARD_X + c * CELL + CELL / 2, BOARD_Y + r * CELL + CELL / 2, board[r][c].hi, 4);
                }
                board.splice(r, 1);
                board.unshift(Array(COLS).fill(null));
                cleared++;
                r++;
            }
        }
        if (cleared > 0) {
            const ptsTable = [0, 100, 300, 500, 800];
            score += ptsTable[cleared] * level;
            lines += cleared;
            level = 1 + Math.floor(lines / 10);
            dropTimer = Math.max(110, 620 - (level - 1) * 52);
            utils.sfx.play('score');
        }
        spawnNext();
    }

    function holdPiece() {
        if (!canHold) return;
        canHold = false;
        utils.sfx.play('dash');
        if (!holdKey) {
            holdKey = current.key;
            spawnNext();
        } else {
            const tmp = holdKey;
            holdKey = current.key;
            current = makePiece(tmp);
        }
    }

    const onKeyDown = (e) => {
        if (isGameOver) {
            if (deathDelay <= 0 && (e.code === 'Space' || e.key === 'r' || e.key === 'R' || e.key === 'Enter')) resetGame();
            return;
        }
        if (utils.paused) return;
        if (e.key === 'r' || e.key === 'R') { resetGame(); return; }

        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
            if (!collides(current, -1, 0)) { current.x--; utils.sfx.play('wall'); }
        } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
            if (!collides(current, 1, 0)) { current.x++; utils.sfx.play('wall'); }
        } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
            if (!collides(current, 0, 1)) { current.y++; score += 1; }
        } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
            const rot = rotateMatrix(current.m);
            for (const kick of [0, -1, 1, -2, 2]) {
                if (!collides(current, kick, 0, rot)) {
                    current.m = rot; current.x += kick; utils.sfx.play('dash'); break;
                }
            }
        } else if (e.code === 'Space') {
            while (!collides(current, 0, 1)) { current.y++; score += 2; }
            lockPiece();
        } else if (e.key === 'c' || e.key === 'C' || e.key === 'Shift') {
            holdPiece();
        }
    };
    const onClick = () => { if (isGameOver && deathDelay <= 0) resetGame(); };

    document.addEventListener('keydown', onKeyDown);
    canvas.addEventListener('click', onClick);
    utils.registerCleanup(() => {
        document.removeEventListener('keydown', onKeyDown);
        canvas.removeEventListener('click', onClick);
    });

    function update() {
        if (deathDelay > 0) deathDelay--;
        if (utils.paused || isGameOver) return;

        const now = performance.now();
        if (now - lastDrop >= dropTimer) {
            lastDrop = now;
            if (!collides(current, 0, 1)) current.y++;
            else lockPiece();
        }

        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.x += p.vx; p.y += p.vy; p.life -= p.decay;
            if (p.life <= 0) particles.splice(i, 1);
        }
    }

    function drawBlock(x, y, sz, c, hi, alpha = 1) {
        ctx.save();
        ctx.globalAlpha = alpha;
        const g = ctx.createLinearGradient(x, y, x + sz, y + sz);
        g.addColorStop(0, hi); g.addColorStop(0.55, c); g.addColorStop(1, '#0f172a');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.roundRect(x + 1, y + 1, sz - 2, sz - 2, 3); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(x + 2, y + 2, sz - 4, 3);
        ctx.restore();
    }

    function drawMiniPreview(key, px, py, label) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.beginPath(); ctx.roundRect(px, py, 105, 92, 10); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 11px Inter, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(label, px + 52, py + 18);
        if (!key) return;
        const s = SHAPES[key];
        const bsz = 16;
        const ox = px + (105 - s.m[0].length * bsz) / 2;
        const oy = py + 28 + (54 - s.m.length * bsz) / 2;
        for (let r = 0; r < s.m.length; r++) {
            for (let c = 0; c < s.m[r].length; c++) {
                if (s.m[r][c]) drawBlock(ox + c * bsz, oy + r * bsz, bsz, s.c, s.hi);
            }
        }
    }

    function draw() {
        ctx.fillStyle = '#070b14';
        ctx.fillRect(0, 0, W, H);

        // Board Frame
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 2;
        ctx.fillRect(BOARD_X, BOARD_Y, COLS * CELL, ROWS * CELL);
        ctx.strokeRect(BOARD_X - 1, BOARD_Y - 1, COLS * CELL + 2, ROWS * CELL + 2);

        // Subtle grid
        ctx.strokeStyle = 'rgba(255,255,255,0.04)';
        ctx.lineWidth = 1;
        for (let c = 1; c < COLS; c++) {
            ctx.beginPath(); ctx.moveTo(BOARD_X + c * CELL, BOARD_Y); ctx.lineTo(BOARD_X + c * CELL, BOARD_Y + ROWS * CELL); ctx.stroke();
        }
        for (let r = 1; r < ROWS; r++) {
            ctx.beginPath(); ctx.moveTo(BOARD_X, BOARD_Y + r * CELL); ctx.lineTo(BOARD_X + COLS * CELL, BOARD_Y + r * CELL); ctx.stroke();
        }

        // Settled blocks
        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                if (board[r][c]) drawBlock(BOARD_X + c * CELL, BOARD_Y + r * CELL, CELL, board[r][c].c, board[r][c].hi);
            }
        }

        // Ghost & Active piece
        if (!isGameOver && current) {
            let gy = current.y;
            while (!collides(current, 0, gy - current.y + 1)) gy++;
            for (let r = 0; r < current.m.length; r++) {
                for (let c = 0; c < current.m[r].length; c++) {
                    if (current.m[r][c]) {
                        drawBlock(BOARD_X + (current.x + c) * CELL, BOARD_Y + (gy + r) * CELL, CELL, current.c, current.hi, 0.22);
                        drawBlock(BOARD_X + (current.x + c) * CELL, BOARD_Y + (current.y + r) * CELL, CELL, current.c, current.hi, 1);
                    }
                }
            }
        }

        // Side Panels
        drawMiniPreview(holdKey, 16, 30, 'HOLD [C]');
        drawMiniPreview(nextKey, BOARD_X + COLS * CELL + 16, 30, 'NEXT');

        const rx = BOARD_X + COLS * CELL + 16;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.beginPath(); ctx.roundRect(rx, 140, 105, 195, 10); ctx.fill();
        ctx.textAlign = 'center';
        ctx.font = 'bold 11px Inter, sans-serif';
        ctx.fillStyle = '#94a3b8'; ctx.fillText('SCORE', rx + 52, 164);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 18px Outfit, sans-serif'; ctx.fillText(score, rx + 52, 186);
        ctx.font = 'bold 11px Inter, sans-serif'; ctx.fillStyle = '#94a3b8'; ctx.fillText('LEVEL', rx + 52, 218);
        ctx.fillStyle = '#38bdf8'; ctx.font = 'bold 18px Outfit, sans-serif'; ctx.fillText(level, rx + 52, 240);
        ctx.font = 'bold 11px Inter, sans-serif'; ctx.fillStyle = '#94a3b8'; ctx.fillText('BEST', rx + 52, 272);
        ctx.fillStyle = '#fde047'; ctx.font = 'bold 16px Outfit, sans-serif'; ctx.fillText(utils.highScore.get('tetris'), rx + 52, 294);

        for (const pt of particles) {
            ctx.globalAlpha = Math.max(0, pt.life);
            ctx.fillStyle = pt.color;
            ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
        }
        ctx.globalAlpha = 1;

        if (isGameOver) {
            ctx.fillStyle = 'rgba(7, 11, 20, 0.86)'; ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#f43f5e'; ctx.font = '900 40px Outfit, sans-serif';
            ctx.fillText('STACK OVERFLOW', W / 2, H / 2 - 42);
            ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText(`Lines: ${lines}   |   Final Score: ${score}`, W / 2, H / 2 + 2);
            if (newRecord) {
                ctx.fillStyle = '#fde047'; ctx.font = 'bold 16px Inter, sans-serif';
                ctx.fillText('🏆 NEW HIGH SCORE!', W / 2, H / 2 + 36);
            }
            ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 15px Inter, sans-serif';
            ctx.fillText('Press SPACE / R or Click to Play Again', W / 2, H / 2 + 78);
        }
        if (utils.paused && !isGameOver) {
            ctx.fillStyle = 'rgba(7, 11, 20, 0.72)'; ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '900 36px Outfit, sans-serif';
            ctx.fillText('PAUSED', W / 2, H / 2);
        }
    }

    resetGame();
    function loop() { update(); draw(); window.currentGameLoop = requestAnimationFrame(loop); }
    loop();
};
