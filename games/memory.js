window.initMemoryGame = () => {
    const canvas = document.getElementById('memoryCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const utils = window.gameUtils;

    const W = canvas.width; // 640
    const H = canvas.height; // 480
    const HUD_H = 42;

    const SYMBOLS = ['💎', '🚀', '⚡', '👑', '🔥', '🛡', '🎯', '🌀', '🔑', '🧬', '🎲', '⭐'];
    const COLORS = ['#38bdf8', '#f43f5e', '#facc15', '#a855f7', '#fb923c', '#22c55e', '#ec4899', '#2dd4bf', '#f59e0b', '#818cf8', '#e2e8f0', '#fde047'];

    let level, cards, flipped, locked, moves, streak, score, elapsed, startTime, isGameOver, newRecord, particles;

    function setupLevel(lvl) {
        level = lvl;
        const cols = lvl === 1 ? 4 : 6;
        const rows = 4;
        const pairs = (cols * rows) / 2;

        const deck = [];
        for (let i = 0; i < pairs; i++) {
            deck.push({ sym: SYMBOLS[i], color: COLORS[i], id: i });
            deck.push({ sym: SYMBOLS[i], color: COLORS[i], id: i });
        }
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }

        const cw = lvl === 1 ? 108 : 84;
        const ch = 88;
        const gap = 14;
        const totalW = cols * cw + (cols - 1) * gap;
        const totalH = rows * ch + (rows - 1) * gap;
        const startX = (W - totalW) / 2;
        const startY = HUD_H + (H - HUD_H - totalH) / 2;

        cards = deck.map((d, idx) => {
            const r = Math.floor(idx / cols);
            const c = idx % cols;
            return {
                ...d,
                x: startX + c * (cw + gap),
                y: startY + r * (ch + gap),
                w: cw, h: ch,
                revealed: false,
                matched: false,
                flipAnim: 0 // 0 = face down, 1 = face up
            };
        });
        flipped = [];
        locked = false;
    }

    function resetGame() {
        moves = 0;
        streak = 0;
        score = 0;
        elapsed = 0;
        startTime = performance.now();
        isGameOver = false;
        newRecord = false;
        particles = [];
        setupLevel(1);
    }

    function spawnParticles(x, y, color, count = 14) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const s = 1 + Math.random() * 3.5;
            particles.push({
                x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                life: 1, decay: 0.03 + Math.random() * 0.03, size: 2 + Math.random() * 3, color
            });
        }
    }

    const onMouseDown = (e) => {
        if (utils.paused || locked) return;
        if (isGameOver) { resetGame(); return; }

        const rect = canvas.getBoundingClientRect();
        const mx = (e.clientX - rect.left) * (W / rect.width);
        const my = (e.clientY - rect.top) * (H / rect.height);

        for (const card of cards) {
            if (mx >= card.x && mx <= card.x + card.w && my >= card.y && my <= card.y + card.h) {
                if (card.revealed || card.matched) return;
                card.revealed = true;
                utils.sfx.play('hit');
                flipped.push(card);

                if (flipped.length === 2) {
                    moves++;
                    locked = true;
                    const [a, b] = flipped;
                    if (a.id === b.id) {
                        a.matched = b.matched = true;
                        streak++;
                        score += 100 * streak;
                        utils.sfx.play('coin');
                        spawnParticles(a.x + a.w / 2, a.y + a.h / 2, a.color, 12);
                        spawnParticles(b.x + b.w / 2, b.y + b.h / 2, b.color, 12);
                        flipped = [];
                        locked = false;

                        if (cards.every(c => c.matched)) {
                            const timeBonus = Math.max(50, 400 - elapsed * 4);
                            score += timeBonus;
                            if (level === 1) {
                                utils.sfx.play('portal');
                                setTimeout(() => { if (cards) setupLevel(2); }, 550);
                            } else {
                                isGameOver = true;
                                utils.sfx.play('win');
                                newRecord = utils.highScore.set('memory', score);
                            }
                        }
                    } else {
                        streak = 0;
                        utils.sfx.play('wall');
                        setTimeout(() => {
                            a.revealed = false;
                            b.revealed = false;
                            flipped = [];
                            locked = false;
                        }, 620);
                    }
                }
                break;
            }
        }
    };

    const onKeyDown = (e) => {
        if (isGameOver && (e.code === 'Space' || e.key === 'r' || e.key === 'R' || e.key === 'Enter')) resetGame();
        else if (e.key === 'r' || e.key === 'R') resetGame();
    };

    canvas.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    utils.registerCleanup(() => {
        canvas.removeEventListener('mousedown', onMouseDown);
        document.removeEventListener('keydown', onKeyDown);
    });

    function update() {
        if (utils.paused || isGameOver) return;
        elapsed = Math.floor((performance.now() - startTime) / 1000);

        for (const c of cards) {
            const target = (c.revealed || c.matched) ? 1 : 0;
            c.flipAnim += (target - c.flipAnim) * 0.24;
        }
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.x += p.vx; p.y += p.vy; p.life -= p.decay;
            if (p.life <= 0) particles.splice(i, 1);
        }
    }

    function draw() {
        const bg = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.7);
        bg.addColorStop(0, '#1e1b4b'); bg.addColorStop(1, '#090d16');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        for (const c of cards) {
            const scaleX = Math.max(0.06, Math.abs(Math.cos(c.flipAnim * Math.PI)));
            const showFront = c.flipAnim > 0.5;
            const cx = c.x + c.w / 2, cy = c.y + c.h / 2;

            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(scaleX, 1);

            ctx.fillStyle = 'rgba(0,0,0,0.45)';
            ctx.beginPath(); ctx.roundRect(-c.w / 2 + 3, -c.h / 2 + 5, c.w, c.h, 10); ctx.fill();

            if (showFront) {
                ctx.fillStyle = c.matched ? 'rgba(15, 23, 42, 0.95)' : '#1e293b';
                ctx.strokeStyle = c.color;
                ctx.lineWidth = c.matched ? 3 : 2;
                ctx.beginPath(); ctx.roundRect(-c.w / 2, -c.h / 2, c.w, c.h, 10); ctx.fill(); ctx.stroke();

                ctx.font = '34px sans-serif';
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(c.sym, 0, 2);
            } else {
                const cg = ctx.createLinearGradient(-c.w / 2, -c.h / 2, c.w / 2, c.h / 2);
                cg.addColorStop(0, '#475569'); cg.addColorStop(1, '#1e293b');
                ctx.fillStyle = cg;
                ctx.strokeStyle = 'rgba(255,255,255,0.2)';
                ctx.lineWidth = 1.5;
                ctx.beginPath(); ctx.roundRect(-c.w / 2, -c.h / 2, c.w, c.h, 10); ctx.fill(); ctx.stroke();

                ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
                ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.stroke();
            }
            ctx.restore();
        }

        for (const pt of particles) {
            ctx.globalAlpha = Math.max(0, pt.life);
            ctx.fillStyle = pt.color;
            ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
        }
        ctx.globalAlpha = 1;

        // HUD
        ctx.fillStyle = '#090d16'; ctx.fillRect(0, 0, W, HUD_H);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.font = 'bold 14px Inter, sans-serif';
        ctx.fillStyle = '#a855f7'; ctx.fillText(`STAGE ${level}/2`, 14, 26);
        ctx.fillStyle = '#fff'; ctx.fillText(`SCORE: ${score}`, 115, 26);
        ctx.fillStyle = '#94a3b8'; ctx.fillText(`BEST: ${utils.highScore.get('memory')}`, 235, 26);
        ctx.fillStyle = '#fde047'; ctx.fillText(`STREAK: ${streak}x`, 355, 26);
        ctx.textAlign = 'right'; ctx.fillStyle = '#38bdf8';
        ctx.fillText(`MOVES: ${moves}  |  ${elapsed}s`, W - 14, 26);

        if (isGameOver) {
            ctx.fillStyle = 'rgba(9, 13, 22, 0.86)'; ctx.fillRect(0, 0, W, H);
            ctx.textAlign = 'center';
            ctx.fillStyle = '#4ade80'; ctx.font = '900 40px Outfit, sans-serif';
            ctx.fillText('VAULT CRACKED!', W / 2, H / 2 - 42);
            ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 18px Inter, sans-serif';
            ctx.fillText(`Moves: ${moves}  |  Time: ${elapsed}s  |  Score: ${score}`, W / 2, H / 2 + 2);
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
