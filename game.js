// ─── Constants ───────────────────────────────────────────
const COLORS = ['white', 'yellow', 'green', 'blue', 'orange', 'red'];
const BOARD_SIZE = 5;
const TILES_PER_COLOR = 4; // 6 colors × 4 = 24 tiles + 1 empty = 25 cells

// ─── Audio ───────────────────────────────────────────────
const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;

function playSound(type) {
    try {
        if (!audioCtx) audioCtx = new AudioCtxClass();
        if (audioCtx.state === 'suspended') audioCtx.resume();

        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);

        const t = audioCtx.currentTime;
        if (type === 'slide') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(300, t);
            osc.frequency.exponentialRampToValueAtTime(150, t + 0.05);
            gain.gain.setValueAtTime(0.25, t);
            gain.gain.exponentialRampToValueAtTime(0.01, t + 0.05);
            osc.start(t); osc.stop(t + 0.05);
        } else if (type === 'win') {
            osc.type = 'square';
            [440, 554, 659, 880].forEach((f, i) => osc.frequency.setValueAtTime(f, t + i * 0.1));
            gain.gain.setValueAtTime(0.25, t);
            gain.gain.linearRampToValueAtTime(0, t + 0.6);
            osc.start(t); osc.stop(t + 0.6);
        } else if (type === 'beep') {
            osc.type = 'square';
            osc.frequency.setValueAtTime(880, t);
            gain.gain.setValueAtTime(0.1, t);
            gain.gain.exponentialRampToValueAtTime(0.01, t + 0.1);
            osc.start(t); osc.stop(t + 0.1);
        } else if (type === 'go') {
            osc.type = 'square';
            osc.frequency.setValueAtTime(1760, t);
            gain.gain.setValueAtTime(0.2, t);
            gain.gain.exponentialRampToValueAtTime(0.01, t + 0.3);
            osc.start(t); osc.stop(t + 0.3);
        }
    } catch (e) { /* ignore audio errors */ }
}

// ─── Board ───────────────────────────────────────────────
// The board is a 5×5 CSS Grid. Each grid position is a ".cell" div.
// A cell either contains a ".tile" child (colored) or is empty.
// This makes overlap structurally impossible.

class Board {
    constructor(boardId, wrapperId) {
        this.boardEl = document.getElementById(boardId);
        this.wrapperEl = document.getElementById(wrapperId);
        // grid[r][c] stores the color string or null (empty)
        this.grid = [];
        this.emptyR = 0;
        this.emptyC = 0;
        this.cellEls = []; // 2D array of cell DOM elements
        this.init();
    }

    init() {
        this.buildGrid();
        this.shuffle(200);
        this.render();
    }

    // Build internal grid data (24 colored tiles + 1 empty)
    buildGrid() {
        // Create color pool: 4 of each of the 6 colors = 24
        const pool = [];
        for (const c of COLORS) {
            for (let i = 0; i < TILES_PER_COLOR; i++) pool.push(c);
        }
        // Fisher-Yates shuffle
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }

        this.grid = [];
        let idx = 0;
        for (let r = 0; r < BOARD_SIZE; r++) {
            const row = [];
            for (let c = 0; c < BOARD_SIZE; c++) {
                if (r === BOARD_SIZE - 1 && c === BOARD_SIZE - 1) {
                    row.push(null); // empty space
                    this.emptyR = r;
                    this.emptyC = c;
                } else {
                    row.push(pool[idx++]);
                }
            }
            this.grid.push(row);
        }
    }

    // Shuffle by performing N random valid swaps (ensures solvability)
    shuffle(n) {
        let prevR = -1, prevC = -1;
        for (let i = 0; i < n; i++) {
            const neighbors = this.getNeighbors();
            // Filter out the previous empty position to avoid immediate undo
            const filtered = neighbors.filter(([r, c]) => !(r === prevR && c === prevC));
            const choices = filtered.length > 0 ? filtered : neighbors;
            const [nr, nc] = choices[Math.floor(Math.random() * choices.length)];

            prevR = this.emptyR;
            prevC = this.emptyC;

            // Swap data only (no DOM)
            this.grid[this.emptyR][this.emptyC] = this.grid[nr][nc];
            this.grid[nr][nc] = null;
            this.emptyR = nr;
            this.emptyC = nc;
        }
    }

    // Get neighboring positions of the empty cell
    getNeighbors() {
        const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        const result = [];
        for (const [dr, dc] of dirs) {
            const nr = this.emptyR + dr;
            const nc = this.emptyC + dc;
            if (nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE) {
                result.push([nr, nc]);
            }
        }
        return result;
    }

    // Full render: rebuild all 25 cell divs from scratch
    render() {
        this.boardEl.innerHTML = '';
        this.cellEls = [];

        for (let r = 0; r < BOARD_SIZE; r++) {
            const row = [];
            for (let c = 0; c < BOARD_SIZE; c++) {
                const cell = document.createElement('div');
                cell.className = 'cell';
                cell.dataset.r = r;
                cell.dataset.c = c;

                const color = this.grid[r][c];
                if (color) {
                    const tile = document.createElement('div');
                    tile.className = `tile color-${color}`;
                    cell.appendChild(tile);
                } else {
                    cell.classList.add('empty');
                }
                this.boardEl.appendChild(cell);
                row.push(cell);
            }
            this.cellEls.push(row);
        }
    }

    // Slide tile at (r,c) toward the empty space.
    // If allowMulti is true and (r,c) shares a row or column with the empty
    // cell, ALL tiles between them shift at once (mobile-only multi-slide).
    // If allowMulti is false, only adjacent tiles can slide (desktop behavior).
    slide(r, c, allowMulti = false) {
        if (this.grid[r][c] === null) return false;

        // Must be in the same row or same column as the empty cell
        if (r !== this.emptyR && c !== this.emptyC) return false;

        // If multi-slide is disabled, require adjacency
        if (!allowMulti && Math.abs(r - this.emptyR) + Math.abs(c - this.emptyC) !== 1) return false;

        // Build list of cells to shift, from the empty cell toward (r,c)
        const steps = [];
        if (r === this.emptyR) {
            // Same row — slide horizontally
            const dir = c > this.emptyC ? 1 : -1;
            for (let cc = this.emptyC + dir; cc !== c + dir; cc += dir) {
                steps.push([r, cc]);
            }
        } else {
            // Same column — slide vertically
            const dir = r > this.emptyR ? 1 : -1;
            for (let rr = this.emptyR + dir; rr !== r + dir; rr += dir) {
                steps.push([rr, c]);
            }
        }

        if (steps.length === 0) return false;

        // Shift data: move each tile one step toward the empty space
        // Process in order: first tile fills the empty, second fills first's spot, etc.
        let prevR = this.emptyR, prevC = this.emptyC;
        for (const [sr, sc] of steps) {
            this.grid[prevR][prevC] = this.grid[sr][sc];

            // Update DOM for this tile
            const srcCell = this.cellEls[sr][sc];
            const dstCell = this.cellEls[prevR][prevC];
            const tileEl = srcCell.querySelector('.tile');
            if (tileEl) {
                const srcRect = srcCell.getBoundingClientRect();
                const dstRect = dstCell.getBoundingClientRect();
                const dx = srcRect.left - dstRect.left;
                const dy = srcRect.top - dstRect.top;

                dstCell.appendChild(tileEl);
                dstCell.classList.remove('empty');

                tileEl.style.transition = 'none';
                tileEl.style.transform = `translate(${dx}px, ${dy}px)`;
                requestAnimationFrame(() => {
                    tileEl.style.transition = 'transform 0.12s ease-out';
                    tileEl.style.transform = 'translate(0, 0)';
                });
            }

            prevR = sr;
            prevC = sc;
        }

        // Last cell in the chain becomes empty
        this.grid[r][c] = null;
        this.cellEls[r][c].classList.add('empty');
        this.emptyR = r;
        this.emptyC = c;

        playSound('slide');
        try { if (navigator.vibrate) navigator.vibrate(10); } catch (e) { }
        return true;
    }

    // Slide by direction (for keyboard input)
    slideDirection(dir) {
        // The tile to move is on the opposite side of the empty space
        let tr = this.emptyR, tc = this.emptyC;
        if (dir === 'up') tr++;
        else if (dir === 'down') tr--;
        else if (dir === 'left') tc++;
        else if (dir === 'right') tc--;

        if (tr >= 0 && tr < BOARD_SIZE && tc >= 0 && tc < BOARD_SIZE) {
            return this.slide(tr, tc);
        }
        return false;
    }

    // Get center 3×3 pattern as a flat array of 9 color strings (or null)
    getCenterPattern() {
        const pattern = [];
        for (let r = 1; r <= 3; r++) {
            for (let c = 1; c <= 3; c++) {
                pattern.push(this.grid[r][c]);
            }
        }
        return pattern;
    }

    checkWin(targetFlat) {
        const center = this.getCenterPattern();
        for (let i = 0; i < 9; i++) {
            if (center[i] !== targetFlat[i]) return false;
        }
        return true;
    }

    highlightWin() { this.wrapperEl.classList.add('win-state'); }
    resetHighlight() { this.wrapperEl.classList.remove('win-state'); }
}

// ─── Game Controller ─────────────────────────────────────

class Game {
    constructor() {
        this.state = 'menu';
        this.mode = 'human';
        this.cpuDifficulty = 'easy';

        this.board1 = new Board('board-p1', 'wrapper-p1');
        this.board2 = new Board('board-p2', 'wrapper-p2');
        this.targetFlat = []; // 9-element flat array

        this.score1 = 0;
        this.score2 = 0;
        this.startTime = 0;
        this.timerInterval = null;
        this.cpuInterval = null;

        this.bindEvents();
    }

    bindEvents() {
        // Menu buttons
        document.getElementById('btn-mode-human').addEventListener('click', () => this.startMatch('human'));
        document.getElementById('btn-mode-cpu').addEventListener('click', () => {
            document.getElementById('menu-main').classList.add('hidden');
            document.getElementById('menu-difficulty').classList.remove('hidden');
        });
        document.getElementById('btn-back-menu').addEventListener('click', () => {
            document.getElementById('menu-main').classList.remove('hidden');
            document.getElementById('menu-difficulty').classList.add('hidden');
        });
        document.querySelectorAll('.diff-buttons .action-button').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.cpuDifficulty = e.target.dataset.diff;
                this.startMatch('cpu');
            });
        });
        document.getElementById('btn-quit').addEventListener('click', () => this.showMenu());
        document.getElementById('btn-quit-result').addEventListener('click', () => this.showMenu());
        document.getElementById('btn-next-round').addEventListener('click', () => this.startRound());

        // Board clicks — delegate from the board element
        document.getElementById('board-p1').addEventListener('click', (e) => {
            if (this.state !== 'playing') return;
            const cell = e.target.closest('.cell');
            if (!cell) return;
            const r = parseInt(cell.dataset.r);
            const c = parseInt(cell.dataset.c);
            if (this.board1.slide(r, c)) this.checkWin();
        });

        document.getElementById('board-p2').addEventListener('click', (e) => {
            if (this.state !== 'playing' || this.mode === 'cpu') return;
            const cell = e.target.closest('.cell');
            if (!cell) return;
            const r = parseInt(cell.dataset.r);
            const c = parseInt(cell.dataset.c);
            if (this.board2.slide(r, c)) this.checkWin();
        });

        // ── Touch: Tap and Swipe gestures for mobile ──
        this._setupTouch('board-p1', this.board1, () => true);
        this._setupTouch('board-p2', this.board2, () => this.mode !== 'cpu');

        // Keyboard
        window.addEventListener('keydown', (e) => {
            if (this.state !== 'playing') return;

            // Player 1: WASD
            const wasdMap = { w: 'up', W: 'up', s: 'down', S: 'down', a: 'left', A: 'left', d: 'right', D: 'right' };
            if (wasdMap[e.key]) {
                if (this.board1.slideDirection(wasdMap[e.key])) this.checkWin();
                return;
            }

            // Player 2: Arrow keys (human mode only)
            if (this.mode === 'human') {
                const arrowMap = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
                if (arrowMap[e.key]) {
                    e.preventDefault();
                    if (this.board2.slideDirection(arrowMap[e.key])) this.checkWin();
                }
            }
        });
    }

    // ── Touch handler setup for a board ──
    _setupTouch(boardId, board, allowCheck) {
        const el = document.getElementById(boardId);
        let startX = 0, startY = 0;
        let isSwiping = false;

        el.addEventListener('touchstart', (e) => {
            if (this.state !== 'playing' || !allowCheck()) return;
            e.preventDefault();
            const t = e.touches[0];
            startX = t.clientX;
            startY = t.clientY;
            isSwiping = false;
        }, { passive: false });

        el.addEventListener('touchmove', (e) => {
            if (this.state !== 'playing' || !allowCheck()) return;
            e.preventDefault();
            const t = e.touches[0];
            const dx = t.clientX - startX;
            const dy = t.clientY - startY;
            if (Math.abs(dx) > 30 || Math.abs(dy) > 30) {
                isSwiping = true;
            }
        }, { passive: false });

        el.addEventListener('touchend', (e) => {
            if (this.state !== 'playing' || !allowCheck()) return;
            e.preventDefault();

            const t = e.changedTouches[0];
            const dx = t.clientX - startX;
            const dy = t.clientY - startY;
            const absDx = Math.abs(dx);
            const absDy = Math.abs(dy);

            if (absDx > 30 || absDy > 30) {
                // Swipe detected — determine direction
                let dir;
                if (absDx > absDy) {
                    dir = dx > 0 ? 'right' : 'left';
                } else {
                    dir = dy > 0 ? 'down' : 'up';
                }
                if (board.slideDirection(dir)) this.checkWin();
            } else if (!isSwiping) {
                // Tap — find the cell under the finger
                const el2 = document.elementFromPoint(t.clientX, t.clientY);
                if (el2) {
                    const cell = el2.closest('.cell');
                    if (cell) {
                        const r = parseInt(cell.dataset.r);
                        const c = parseInt(cell.dataset.c);
                        if (board.slide(r, c, true)) this.checkWin();
                    }
                }
            }
        }, { passive: false });
    }

    showMenu() {
        this.state = 'menu';
        clearInterval(this.timerInterval);
        clearInterval(this.cpuInterval);
        document.body.classList.remove('mobile-cpu');
        document.getElementById('menu-overlay').classList.remove('hidden');
        document.getElementById('result-overlay').classList.add('hidden');
        document.getElementById('menu-main').classList.remove('hidden');
        document.getElementById('menu-difficulty').classList.add('hidden');
        this.board1.resetHighlight();
        this.board2.resetHighlight();
    }

    startMatch(mode) {
        try { if (!audioCtx) audioCtx = new AudioCtxClass(); } catch (e) { }
        this.mode = mode;
        this.score1 = 0;
        this.score2 = 0;
        this.updateScores();
        document.getElementById('menu-overlay').classList.add('hidden');

        // On mobile, hide CPU board to save space
        if (mode === 'cpu') {
            document.body.classList.add('mobile-cpu');
        } else {
            document.body.classList.remove('mobile-cpu');
        }

        if (mode === 'cpu') {
            document.getElementById('name-p2').innerText = `CPU (${this.cpuDifficulty})`;
            document.getElementById('hint-p2').innerHTML = `Difficulty: ${this.cpuDifficulty.toUpperCase()}`;
        } else {
            document.getElementById('name-p2').innerText = 'Player 2';
            document.getElementById('hint-p2').innerHTML = 'Controls: <kbd>↑</kbd> <kbd>←</kbd> <kbd>↓</kbd> <kbd>→</kbd> or <span class="click-hint">Click</span>';
        }

        this.startRound();
    }

    generateTarget() {
        const pool = [];
        for (const c of COLORS) {
            for (let i = 0; i < TILES_PER_COLOR; i++) pool.push(c);
        }
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }

        this.targetFlat = pool.slice(0, 9);

        const boardEl = document.getElementById('target-board');
        boardEl.innerHTML = '';
        for (const color of this.targetFlat) {
            const tile = document.createElement('div');
            tile.className = `target-tile color-${color}`;
            boardEl.appendChild(tile);
        }
    }

    startRound() {
        document.getElementById('result-overlay').classList.add('hidden');
        this.board1.resetHighlight();
        this.board2.resetHighlight();
        this.cpuPlan = null; // Reset CPU plan for new round

        this.generateTarget();
        this.board1.buildGrid();
        this.board1.shuffle(200);
        this.board1.render();
        this.board2.buildGrid();
        this.board2.shuffle(200);
        this.board2.render();

        document.getElementById('timer').innerText = '00.00';
        this.startCountdown();
    }

    startCountdown() {
        this.state = 'countdown';
        const overlay = document.getElementById('countdown-overlay');
        const text = document.getElementById('countdown-text');
        overlay.classList.remove('hidden');

        let count = 3;
        text.innerText = count;
        playSound('beep');

        const iv = setInterval(() => {
            count--;
            if (count > 0) {
                text.innerText = count;
                playSound('beep');
            } else {
                clearInterval(iv);
                text.innerText = 'GO!';
                playSound('go');
                setTimeout(() => {
                    overlay.classList.add('hidden');
                    this.startGameplay();
                }, 500);
            }
        }, 1000);
    }

    startGameplay() {
        this.state = 'playing';
        this.startTime = Date.now();

        this.timerInterval = setInterval(() => {
            const elapsed = (Date.now() - this.startTime) / 1000;
            document.getElementById('timer').innerText = elapsed.toFixed(2).padStart(5, '0');
        }, 30);

        if (this.mode === 'cpu') {
            const speeds = { easy: 800, medium: 400, hard: 200 };
            this.cpuInterval = setInterval(() => this.cpuMove(), speeds[this.cpuDifficulty] || 800);
        }
    }

    checkWin() {
        const p1 = this.board1.checkWin(this.targetFlat);
        const p2 = this.board2.checkWin(this.targetFlat);

        if (p1 || p2) {
            this.state = 'result';
            playSound('win');
            clearInterval(this.timerInterval);
            clearInterval(this.cpuInterval);

            const elapsed = ((Date.now() - this.startTime) / 1000).toFixed(2);
            document.getElementById('result-time').innerText = `Time: ${elapsed}s`;

            let winner = '';
            if (p1 && p2) {
                winner = "It's a Tie!";
            } else if (p1) {
                winner = 'Player 1 Wins!';
                this.score1++;
                this.board1.highlightWin();
            } else {
                winner = this.mode === 'cpu' ? 'CPU Wins!' : 'Player 2 Wins!';
                this.score2++;
                this.board2.highlightWin();
            }

            this.updateScores();
            document.getElementById('result-winner').innerText = winner;

            setTimeout(() => {
                document.getElementById('result-overlay').classList.remove('hidden');
            }, 600);
        }
    }

    updateScores() {
        document.getElementById('score-p1').innerText = this.score1;
        document.getElementById('score-p2').innerText = this.score2;
    }

    // ─── CPU AI ──────────────────────────────────────────
    // Plan-based: the CPU pre-computes a full move sequence to solve the center
    // 3×3, then executes moves one at a time. This avoids the back-and-forth
    // problem of greedy 1-move evaluation.

    cpuMove() {
        if (this.state !== 'playing') return;

        const b = this.board2;

        if (this.cpuDifficulty === 'easy') {
            // Easy: biased random — no planning
            const neighbors = b.getNeighbors();
            if (neighbors.length === 0) return;
            const centerBiased = neighbors.filter(([r, c]) => r >= 1 && r <= 3 && c >= 1 && c <= 3);
            if (centerBiased.length > 0 && Math.random() < 0.4) {
                const [r, c] = centerBiased[Math.floor(Math.random() * centerBiased.length)];
                b.slide(r, c);
            } else {
                const [r, c] = neighbors[Math.floor(Math.random() * neighbors.length)];
                b.slide(r, c);
            }
            this.checkWin();
            return;
        }

        // Medium & Hard: plan-based solver
        // If we don't have a plan or it's empty, compute one
        if (!this.cpuPlan || this.cpuPlan.length === 0) {
            const budget = this.cpuDifficulty === 'hard' ? 80000 : 40000;
            this.cpuPlan = this.computePlan(b, budget);
        }

        // If board is nearly solved (6+ matches) but plan is still long,
        // force a replan — the endgame BFS can handle the tricky last tiles
        if (this.cpuPlan && this.cpuPlan.length > 8) {
            const matches = this._countBoardMatches(b);
            if (matches >= 6) {
                const budget = this.cpuDifficulty === 'hard' ? 80000 : 40000;
                this.cpuPlan = this.computePlan(b, budget);
            }
        }

        // Execute next move from the plan
        if (this.cpuPlan && this.cpuPlan.length > 0) {
            const [mr, mc] = this.cpuPlan.shift();
            // Validate the move is still legal (board state might have changed)
            if (!b.slide(mr, mc)) {
                // Plan became invalid — recompute
                this.cpuPlan = null;
            }
        } else {
            // Fallback: random move if planner failed
            const neighbors = b.getNeighbors();
            if (neighbors.length > 0) {
                const [r, c] = neighbors[Math.floor(Math.random() * neighbors.length)];
                b.slide(r, c);
            }
        }

        // Medium: occasionally replan (adds imperfection / human-like behavior)
        if (this.cpuDifficulty === 'medium' && this.cpuPlan && this.cpuPlan.length > 0) {
            if (Math.random() < 0.03) this.cpuPlan = null; // ~3% chance to replan
        }

        this.checkWin();
    }

    // Count how many center 3×3 tiles currently match the target
    _countBoardMatches(board) {
        let m = 0, ti = 0;
        for (let r = 1; r <= 3; r++)
            for (let c = 1; c <= 3; c++)
                if (board.grid[r][c] === this.targetFlat[ti++]) m++;
        return m;
    }

    // Compute a full move plan.
    // Two-phase approach:
    //   Phase 1 (endgame): If 6+ center tiles match, use pure BFS to find the exact
    //     shortest solution. BFS willingly explores "worse" states, which is critical
    //     when finishing the last 1-3 tiles requires temporarily breaking correct ones.
    //   Phase 2 (general): A*-style search with heuristic minus path-length penalty.
    computePlan(board, maxStates) {
        const SIZE = BOARD_SIZE;
        const target = this.targetFlat;
        const idx = (r, c) => r * SIZE + c;

        const toFlat = (grid) => {
            const f = new Array(SIZE * SIZE);
            for (let r = 0; r < SIZE; r++)
                for (let c = 0; c < SIZE; c++)
                    f[r * SIZE + c] = grid[r][c];
            return f;
        };

        const getNeighbors = (er, ec) => {
            const out = [];
            if (er > 0) out.push([er - 1, ec]);
            if (er < SIZE - 1) out.push([er + 1, ec]);
            if (ec > 0) out.push([er, ec - 1]);
            if (ec < SIZE - 1) out.push([er, ec + 1]);
            return out;
        };

        const countMatches = (flat) => {
            let m = 0, ti = 0;
            for (let r = 1; r <= 3; r++)
                for (let c = 1; c <= 3; c++)
                    if (flat[idx(r, c)] === target[ti++]) m++;
            return m;
        };

        const heuristic = (flat) => {
            let score = 0, ti = 0;
            for (let r = 1; r <= 3; r++) {
                for (let c = 1; c <= 3; c++) {
                    const tc = target[ti];
                    if (flat[idx(r, c)] === tc) {
                        score += 100;
                    } else {
                        let minDist = 20;
                        for (let br = 0; br < SIZE; br++)
                            for (let bc = 0; bc < SIZE; bc++)
                                if (flat[idx(br, bc)] === tc)
                                    minDist = Math.min(minDist, Math.abs(br - r) + Math.abs(bc - c));
                        score += (8 - minDist) * 5;
                    }
                    ti++;
                }
            }
            return score;
        };

        const stateKey = (flat, er, ec) => {
            // Only track the 25 grid values + empty position
            let k = '';
            for (let i = 0; i < SIZE * SIZE; i++) k += (flat[i] || '_')[0];
            return k + er + ec;
        };

        const initFlat = toFlat(board.grid);
        const matches = countMatches(initFlat);
        if (matches >= 9) return [];

        // ── Phase 1: Endgame BFS (when 6+ tiles already match) ──
        // Pure BFS explores states level-by-level (by move count), guaranteed to
        // find the shortest solution. It doesn't care about score drops, so it
        // handles the "temporarily break a tile to fix the last one" case.
        if (matches >= 6) {
            const result = this._endgameBFS(initFlat, board.emptyR, board.emptyC, idx, getNeighbors, countMatches, stateKey);
            if (result && result.length > 0) return result;
        }

        // ── Phase 2: A*-style search (general case) ──
        const visited = new Set();
        visited.add(stateKey(initFlat, board.emptyR, board.emptyC));

        // Priority = heuristic(state) - pathLength * 2
        // The path-length penalty prevents the search from endlessly wandering
        // and encourages it to find solutions, not just high-scoring dead ends.
        const buckets = {};
        const addToBucket = (priority, state) => {
            const key = Math.floor(priority);
            if (!buckets[key]) buckets[key] = [];
            buckets[key].push(state);
        };
        const popBest = () => {
            const keys = Object.keys(buckets).map(Number).sort((a, b) => b - a);
            for (const k of keys) {
                if (buckets[k] && buckets[k].length > 0) return buckets[k].pop();
            }
            return null;
        };

        for (const [nr, nc] of getNeighbors(board.emptyR, board.emptyC)) {
            const flat = initFlat.slice();
            flat[idx(board.emptyR, board.emptyC)] = flat[idx(nr, nc)];
            flat[idx(nr, nc)] = null;
            const key = stateKey(flat, nr, nc);
            if (!visited.has(key)) {
                visited.add(key);
                const sc = heuristic(flat);
                const priority = sc - 2; // pathLength=1, penalty=2*1
                addToBucket(priority, {
                    flat, emptyR: nr, emptyC: nc,
                    moves: [[nr, nc]], score: sc,
                    prevR: board.emptyR, prevC: board.emptyC
                });
            }
        }

        let bestState = null;
        let bestScore = heuristic(initFlat);
        let explored = 0;

        while (explored < maxStates) {
            const state = popBest();
            if (!state) break;
            explored++;

            if (state.score > bestScore) {
                bestScore = state.score;
                bestState = state;
            }
            if (state.score >= 900) break;
            if (state.moves.length >= 150) continue;

            for (const [nr, nc] of getNeighbors(state.emptyR, state.emptyC)) {
                if (nr === state.prevR && nc === state.prevC) continue;
                const flat = state.flat.slice();
                flat[idx(state.emptyR, state.emptyC)] = flat[idx(nr, nc)];
                flat[idx(nr, nc)] = null;
                const key = stateKey(flat, nr, nc);
                if (visited.has(key)) continue;
                visited.add(key);
                const sc = heuristic(flat);
                const priority = sc - state.moves.length * 2;
                addToBucket(priority, {
                    flat, emptyR: nr, emptyC: nc,
                    moves: [...state.moves, [nr, nc]], score: sc,
                    prevR: state.emptyR, prevC: state.emptyC
                });
            }
        }

        return bestState ? bestState.moves : [];
    }

    // Dedicated endgame solver: pure BFS (breadth-first by move count).
    // This WILL temporarily decrease the score to find the solution.
    _endgameBFS(initFlat, emptyR, emptyC, idx, getNeighbors, countMatches, stateKey) {
        const MAX_ENDGAME = 100000;
        const MAX_DEPTH = 40;

        const visited = new Set();
        visited.add(stateKey(initFlat, emptyR, emptyC));

        // BFS queue: process in FIFO order (shortest path first)
        let queue = [];
        for (const [nr, nc] of getNeighbors(emptyR, emptyC)) {
            const flat = initFlat.slice();
            flat[idx(emptyR, emptyC)] = flat[idx(nr, nc)];
            flat[idx(nr, nc)] = null;
            const key = stateKey(flat, nr, nc);
            if (!visited.has(key)) {
                visited.add(key);
                queue.push({ flat, emptyR: nr, emptyC: nc, moves: [[nr, nc]], prevR: emptyR, prevC: emptyC });
            }
        }

        let explored = 0;
        while (queue.length > 0 && explored < MAX_ENDGAME) {
            const state = queue.shift();
            explored++;

            // Check if solved
            if (countMatches(state.flat) >= 9) return state.moves;

            if (state.moves.length >= MAX_DEPTH) continue;

            for (const [nr, nc] of getNeighbors(state.emptyR, state.emptyC)) {
                if (nr === state.prevR && nc === state.prevC) continue;
                const flat = state.flat.slice();
                flat[idx(state.emptyR, state.emptyC)] = flat[idx(nr, nc)];
                flat[idx(nr, nc)] = null;
                const key = stateKey(flat, nr, nc);
                if (visited.has(key)) continue;
                visited.add(key);
                queue.push({
                    flat, emptyR: nr, emptyC: nc,
                    moves: [...state.moves, [nr, nc]],
                    prevR: state.emptyR, prevC: state.emptyC
                });
            }
        }

        return null; // endgame BFS failed, fall through to A*
    }
}

// ─── Init ────────────────────────────────────────────────
window.onload = () => { window.gameInstance = new Game(); };
