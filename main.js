// Shared Game Utilities: Web Audio SFX, High Scores, Lifecycle & Pause
(function () {
    let audioCtx = null;
    let isMuted = localStorage.getItem('gz_muted') === 'true';

    function getAudioCtx() {
        if (isMuted) return null;
        if (!audioCtx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (Ctx) audioCtx = new Ctx();
        }
        if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
        }
        return audioCtx;
    }

    function playTone(freq, duration, type = 'square', volume = 0.08, endFreq = null, delay = 0) {
        try {
            const ctx = getAudioCtx();
            if (!ctx) return;
            const now = ctx.currentTime + delay;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, now);
            if (endFreq !== null) {
                osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
            }
            gain.gain.setValueAtTime(volume, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + duration);
        } catch (_) {}
    }

    function playNoise(duration, volume = 0.08, filterFreq = 800) {
        try {
            const ctx = getAudioCtx();
            if (!ctx) return;
            const bufferSize = Math.floor(ctx.sampleRate * duration);
            const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

            const noise = ctx.createBufferSource();
            noise.buffer = buffer;

            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = filterFreq;

            const gain = ctx.createGain();
            const now = ctx.currentTime;
            gain.gain.setValueAtTime(volume, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

            noise.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            noise.start(now);
        } catch (_) {}
    }

    window.gameUtils = {
        paused: false,
        cleanupFns: [],

        registerCleanup(fn) {
            if (typeof fn === 'function') this.cleanupFns.push(fn);
        },

        runCleanup() {
            while (this.cleanupFns.length) {
                const fn = this.cleanupFns.pop();
                try { fn(); } catch (_) {}
            }
            if (window.currentGameLoop) {
                cancelAnimationFrame(window.currentGameLoop);
                window.currentGameLoop = null;
            }
            this.paused = false;
        },

        sfx: {
            get muted() { return isMuted; },
            toggleMute() {
                isMuted = !isMuted;
                localStorage.setItem('gz_muted', String(isMuted));
                return isMuted;
            },
            play(name) {
                if (isMuted) return;
                switch (name) {
                    case 'hit':
                        playTone(480, 0.08, 'triangle', 0.1, 220);
                        break;
                    case 'wall':
                        playTone(260, 0.06, 'sine', 0.07, 160);
                        break;
                    case 'coin':
                        playTone(880, 0.08, 'sine', 0.09, 1320);
                        playTone(1320, 0.12, 'sine', 0.08, 1760, 0.06);
                        break;
                    case 'powerup':
                        playTone(440, 0.09, 'triangle', 0.09, 660, 0);
                        playTone(660, 0.09, 'triangle', 0.09, 880, 0.07);
                        playTone(880, 0.14, 'triangle', 0.1, 1320, 0.14);
                        break;
                    case 'score':
                        playTone(523, 0.1, 'triangle', 0.1);
                        playTone(659, 0.1, 'triangle', 0.1, null, 0.08);
                        playTone(784, 0.18, 'triangle', 0.1, null, 0.16);
                        break;
                    case 'losePoint':
                        playTone(300, 0.15, 'sawtooth', 0.08, 130);
                        break;
                    case 'hurt':
                        playTone(180, 0.18, 'sawtooth', 0.11, 65);
                        playNoise(0.14, 0.09, 500);
                        break;
                    case 'dash':
                        playNoise(0.1, 0.06, 2200);
                        playTone(320, 0.1, 'sine', 0.05, 620);
                        break;
                    case 'slash':
                        playNoise(0.08, 0.07, 3000);
                        playTone(520, 0.08, 'triangle', 0.06, 180);
                        break;
                    case 'heavy':
                        playTone(140, 0.22, 'sawtooth', 0.12, 45);
                        playNoise(0.16, 0.12, 900);
                        break;
                    case 'block':
                        playTone(760, 0.09, 'square', 0.06, 480);
                        break;
                    case 'explosion':
                        playNoise(0.35, 0.16, 420);
                        playTone(130, 0.35, 'sawtooth', 0.12, 32);
                        break;
                    case 'portal':
                        playTone(392, 0.12, 'sine', 0.08, 784, 0);
                        playTone(587, 0.12, 'sine', 0.08, 1174, 0.08);
                        playTone(784, 0.2, 'sine', 0.09, 1568, 0.16);
                        break;
                    case 'win':
                        playTone(523, 0.12, 'triangle', 0.1, null, 0);
                        playTone(659, 0.12, 'triangle', 0.1, null, 0.1);
                        playTone(784, 0.12, 'triangle', 0.1, null, 0.2);
                        playTone(1046, 0.28, 'triangle', 0.12, null, 0.3);
                        break;
                    case 'gameover':
                        playTone(392, 0.15, 'sawtooth', 0.09, 349, 0);
                        playTone(349, 0.15, 'sawtooth', 0.09, 311, 0.16);
                        playTone(293, 0.32, 'sawtooth', 0.1, 146, 0.32);
                        break;
                }
            }
        },

        highScore: {
            get(gameId) {
                const val = parseInt(localStorage.getItem(`gz_hs_${gameId}`) || '0', 10);
                return Number.isFinite(val) ? val : 0;
            },
            set(gameId, score) {
                const clean = Math.floor(score);
                const prev = this.get(gameId);
                if (clean > prev) {
                    localStorage.setItem(`gz_hs_${gameId}`, String(clean));
                    this.refreshUI();
                    return true;
                }
                return false;
            },
            refreshUI() {
                [
                    'sports', 'adventure', 'racing', 'fighting',
                    'shooter', 'breaker', 'survival',
                    'snake', 'flappy', 'tetris', 'airhockey', 'sniper', 'mines', 'memory'
                ].forEach(id => {
                    const el = document.getElementById(`hs-${id}`);
                    if (el) el.textContent = String(this.get(id));
                });
            }
        }
    };
})();

document.addEventListener('DOMContentLoaded', () => {
    window.gameUtils.highScore.refreshUI();

    // Smooth scrolling for navigation and quick-jump links
    document.querySelectorAll('.main-nav a, .hero-quick-grid a').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            e.preventDefault();
            const targetId = this.getAttribute('href').substring(1);
            const targetEl = document.getElementById(targetId);
            if (targetEl) {
                targetEl.scrollIntoView({ behavior: 'smooth' });
            }
        });
    });

    // Prevent page scrolling on game control keys while a game is running
    document.addEventListener('keydown', (e) => {
        if (!window.app || !window.app.currentGameId) {
            if (e.key === 'Escape') window.app.closeGameDetails();
            return;
        }
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea') return;

        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', ' '].includes(e.key) || e.code === 'Space') {
            e.preventDefault();
        }
        if (e.key === 'p' || e.key === 'P') {
            window.app.togglePause();
        } else if (e.key === 'Escape') {
            window.app.togglePause();
        }
    }, { passive: false });

    // Detailed Data for Non-Playable Games
    const detailedGames = {
        'rpg': {
            title: 'Cybernetic Soul',
            category: 'Action RPG / Cyberpunk',
            desc: 'In the year 2142, humanity is merging with machines. You play as a rogue agent navigating the treacherous neon-lit streets of Neo-Veridia. Engage in deep dialogue choices, robust skill-tree progressions, and high-octane cybernetic combat. Will you save what remains of humanity or embrace the singularity?',
            heroImage: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?q=80&w=1200&auto=format&fit=crop',
            color: '#10b981',
            features: [
                { title: 'Rich Storyline', desc: 'Over 50 hours of branching narratives and multiple endings.' },
                { title: 'Cyber-Implants', desc: 'Customize your body with over 100 unique augmentations.' }
            ]
        },
        'strategy': {
            title: 'Stellar Command',
            category: 'Grand Strategy / Sci-Fi',
            desc: 'Take control of a fledgling space-faring civilization. Explore uncharted star systems, research groundbreaking technologies, and engage in diplomacy or ruthless warfare with alien factions. Every decision shapes the destiny of your empire in this procedurally generated galaxy.',
            heroImage: 'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?q=80&w=1200&auto=format&fit=crop',
            color: '#14b8a6',
            features: [
                { title: 'Massive Scale', desc: 'Command hundreds of ships in real-time tactical battles.' },
                { title: 'Deep Diplomacy', desc: 'Form federations, break treaties, and manipulate galactic markets.' }
            ]
        },
        'puzzle': {
            title: 'Quantum Enigma',
            category: 'First-Person Puzzle',
            desc: 'Step into a world where the laws of physics are mere suggestions. Quantum Enigma challenges you to think in four dimensions. Manipulate gravity, create paradoxes, and warp time to navigate beautifully crafted, mind-bending architecture. It is a true test of intellect and perception.',
            heroImage: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1200&auto=format&fit=crop',
            color: '#8b5cf6',
            features: [
                { title: 'Mind-Bending Mechanics', desc: 'Walk on walls, reverse time, and clone objects to solve puzzles.' },
                { title: 'Stunning Visuals', desc: 'Breathtaking surreal landscapes powered by Unreal Engine 5.' }
            ]
        }
    };

    const gameConfigs = {
        sports: {
            canvasHtml: '<canvas id="sportsCanvas" width="800" height="400" tabindex="0" style="width:100%; height:auto;"></canvas>',
            hint: 'W/S or ↑/↓ Move • Space Start • 1-4 Mode • P Pause',
            init: () => window.initSportsGame && window.initSportsGame()
        },
        adventure: {
            canvasHtml: '<canvas id="adventureCanvas" width="800" height="520" tabindex="0" style="width:100%; height:auto;"></canvas>',
            hint: 'WASD / Arrows Move • R Restart • P Pause',
            init: () => window.initAdventureGame && window.initAdventureGame()
        },
        racing: {
            canvasHtml: '<canvas id="racingCanvas" width="420" height="600" tabindex="0" style="max-height: 600px; width:auto;"></canvas>',
            hint: '←/→ Steer • ↑/↓ Speed • Space Nitro • P Pause',
            init: () => window.initRacingGame && window.initRacingGame()
        },
        fighting: {
            canvasHtml: '<canvas id="fightingCanvas" width="800" height="420" tabindex="0" style="width:100%; height:auto;"></canvas>',
            hint: 'A/D Move • W Jump • S Block • Space Slash • E Special • Shift Dash',
            init: () => window.initFightingGame && window.initFightingGame()
        },
        shooter: {
            canvasHtml: '<canvas id="shooterCanvas" width="800" height="500" tabindex="0" style="width:100%; height:auto;"></canvas>',
            hint: 'WASD/Mouse Move • Space/Click Fire • E/Shift EMP • F Auto-Fire',
            init: () => window.initShooterGame && window.initShooterGame()
        },
        breaker: {
            canvasHtml: '<canvas id="breakerCanvas" width="800" height="480" tabindex="0" style="width:100%; height:auto;"></canvas>',
            hint: 'Mouse or A/D Move • Space/Click Launch & Fire Lasers • P Pause',
            init: () => window.initBreakerGame && window.initBreakerGame()
        },
        survival: {
            canvasHtml: '<canvas id="survivalCanvas" width="800" height="500" tabindex="0" style="width:100%; height:auto;"></canvas>',
            hint: 'WASD Move • Mouse Aim & Shoot • R Reload • G/Space Grenade • Q Switch',
            init: () => window.initSurvivalGame && window.initSurvivalGame()
        },
        snake: {
            canvasHtml: '<canvas id="snakeCanvas" width="800" height="500" tabindex="0" style="width:100%; height:auto;"></canvas>',
            hint: 'WASD / Arrows Move • R Restart • P Pause',
            init: () => window.initSnakeGame && window.initSnakeGame()
        },
        flappy: {
            canvasHtml: '<canvas id="flappyCanvas" width="800" height="460" tabindex="0" style="width:100%; height:auto;"></canvas>',
            hint: 'Space / W / ↑ / Click Thrust • R Restart • P Pause',
            init: () => window.initFlappyGame && window.initFlappyGame()
        },
        tetris: {
            canvasHtml: '<canvas id="tetrisCanvas" width="520" height="560" tabindex="0" style="max-height: 560px; width:auto;"></canvas>',
            hint: '←/→ Move • ↑ Rotate • ↓ Soft Drop • Space Hard Drop • C Hold',
            init: () => window.initTetrisGame && window.initTetrisGame()
        },
        airhockey: {
            canvasHtml: '<canvas id="airhockeyCanvas" width="800" height="440" tabindex="0" style="width:100%; height:auto;"></canvas>',
            hint: 'Mouse or WASD Move Striker • First to 7 Wins • R Restart',
            init: () => window.initAirhockeyGame && window.initAirhockeyGame()
        },
        sniper: {
            canvasHtml: '<canvas id="sniperCanvas" width="800" height="480" tabindex="0" style="width:100%; height:auto;"></canvas>',
            hint: 'Mouse Aim & Click Shoot • R Reload • Avoid Green SAFE Targets',
            init: () => window.initSniperGame && window.initSniperGame()
        },
        mines: {
            canvasHtml: '<canvas id="minesCanvas" width="640" height="520" tabindex="0" style="max-height: 520px; width:auto;"></canvas>',
            hint: 'Left-Click Dig • Right-Click or F Flag Mode • R Restart',
            init: () => window.initMinesGame && window.initMinesGame()
        },
        memory: {
            canvasHtml: '<canvas id="memoryCanvas" width="640" height="480" tabindex="0" style="max-height: 480px; width:auto;"></canvas>',
            hint: 'Click Cards to Match Pairs • R Restart • P Pause',
            init: () => window.initMemoryGame && window.initMemoryGame()
        }
    };

    window.app = {
        currentGameId: null,

        launchGame(gameId) {
            window.gameUtils.runCleanup();

            // Restore all thumbnails and clear old canvases/toolbars
            document.querySelectorAll('.game-visual').forEach(visual => {
                const img = visual.querySelector('.game-thumbnail');
                if (img) img.classList.remove('hidden');
                const oldCanvas = visual.querySelector('canvas');
                if (oldCanvas) oldCanvas.remove();
                const oldBar = visual.querySelector('.game-controls-bar');
                if (oldBar) oldBar.remove();
            });

            const config = gameConfigs[gameId];
            const visualContainer = document.getElementById(`visual-${gameId}`);
            if (!config || !visualContainer) return;

            this.currentGameId = gameId;

            const thumb = visualContainer.querySelector('.game-thumbnail');
            if (thumb) thumb.classList.add('hidden');

            visualContainer.insertAdjacentHTML('beforeend', config.canvasHtml);

            // Create clean toolbar below canvas
            const bar = document.createElement('div');
            bar.className = 'game-controls-bar';

            const restartBtn = document.createElement('button');
            restartBtn.className = 'game-ctrl-btn';
            restartBtn.innerHTML = '↻ Restart';
            restartBtn.onclick = () => this.restartGame();

            const pauseBtn = document.createElement('button');
            pauseBtn.className = 'game-ctrl-btn';
            pauseBtn.id = 'gz-pause-btn';
            pauseBtn.innerHTML = '⏸ Pause';
            pauseBtn.onclick = () => this.togglePause();

            const soundBtn = document.createElement('button');
            soundBtn.className = 'game-ctrl-btn';
            soundBtn.id = 'gz-sound-btn';
            soundBtn.innerHTML = window.gameUtils.sfx.muted ? '🔇 Muted' : '🔊 Sound';
            soundBtn.onclick = () => {
                const muted = window.gameUtils.sfx.toggleMute();
                soundBtn.innerHTML = muted ? '🔇 Muted' : '🔊 Sound';
            };

            const stopBtn = document.createElement('button');
            stopBtn.className = 'game-ctrl-btn danger';
            stopBtn.innerHTML = '✕ Stop';
            stopBtn.onclick = () => this.stopCurrentGame(gameId);

            const hintSpan = document.createElement('span');
            hintSpan.className = 'game-hint-text';
            hintSpan.textContent = config.hint;

            bar.append(restartBtn, pauseBtn, soundBtn, stopBtn, hintSpan);
            visualContainer.appendChild(bar);

            config.init();

            const canvas = visualContainer.querySelector('canvas');
            if (canvas) canvas.focus({ preventScroll: true });
        },

        restartGame() {
            if (!this.currentGameId) return;
            this.launchGame(this.currentGameId);
        },

        togglePause() {
            if (!this.currentGameId) return;
            window.gameUtils.paused = !window.gameUtils.paused;
            const btn = document.getElementById('gz-pause-btn');
            if (btn) {
                btn.innerHTML = window.gameUtils.paused ? '▶ Resume' : '⏸ Pause';
                btn.classList.toggle('active', window.gameUtils.paused);
            }
        },

        stopCurrentGame(gameId) {
            window.gameUtils.runCleanup();

            const targetId = gameId || this.currentGameId;
            const visualContainer = document.getElementById(`visual-${targetId}`);
            if (visualContainer) {
                const thumb = visualContainer.querySelector('.game-thumbnail');
                if (thumb) thumb.classList.remove('hidden');
                const oldCanvas = visualContainer.querySelector('canvas');
                if (oldCanvas) oldCanvas.remove();
                const oldBar = visualContainer.querySelector('.game-controls-bar');
                if (oldBar) oldBar.remove();
            }

            this.currentGameId = null;
        },

        showGameDetails(gameId) {
            const data = detailedGames[gameId];
            if (!data) return;

            document.getElementById('modalHero').style.backgroundImage = `url('${data.heroImage}')`;
            document.getElementById('modalCategory').innerText = data.category;
            document.getElementById('modalCategory').style.color = data.color;
            document.getElementById('modalTitle').innerText = data.title;
            document.getElementById('modalDesc').innerText = data.desc;

            const featuresContainer = document.getElementById('modalFeatures');
            featuresContainer.innerHTML = '';
            data.features.forEach(f => {
                featuresContainer.innerHTML += `
                    <div class="feature-item">
                        <h4>${f.title}</h4>
                        <p>${f.desc}</p>
                    </div>
                `;
            });

            document.getElementById('gameModal').classList.add('active');
            document.body.style.overflow = 'hidden';
        },

        closeGameDetails(event) {
            if (event && event.target.id !== 'gameModal' && !event.target.classList.contains('modal-close')) {
                if (event.target.closest('.modal-content') && !event.target.closest('.modal-close')) {
                    return;
                }
            }
            document.getElementById('gameModal').classList.remove('active');
            document.body.style.overflow = 'auto';
        }
    };
});
