import { rt, t, userName, guarded, softThrowRoll } from '../state.js';

/* ============================================================
   CHESS
   ============================================================ */
let chessLoadTries = 0;

export function loadChessScript() {
    if (typeof Chess === 'undefined') {
        const script = document.createElement('script');
        // chess.js 0.10.3 (BSD-2, Jeff Hlywa) ships with the extension: no code from a third-party server
        script.src = new URL('../chess.js', import.meta.url).href;
        script.onload = () => console.log('[RPG Game] chess.js loaded.');
        document.head.appendChild(script);
    }
}

export function initChessGame() {
    loadChessScript();
    if (typeof Chess === 'undefined') {
        if (++chessLoadTries > 50) {
            chessLoadTries = 0;
            toastr.error(t('chess_load_err'));
            rt.gameState.active = false;
            rt.hooks.renderGameArea();
            return;
        }
        setTimeout(guarded(initChessGame), 150);
        return;
    }
    chessLoadTries = 0;
    rt.chessInstance = new Chess();
    rt.gameState.selectedSquare = null;
    rt.gameState.turn = 'user';
    rt.gameState.winner = null;
    rt.hooks.addGameChatMessage('system', t('chess_start', { name: rt.gameState.opponentName }));
    rt.hooks.renderGameArea();
}

export function chessPieceVal(type) {
    return ({ p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 })[type] || 0;
}

// Evaluate one candidate move with optional 1-ply recapture safety check (for skill >= 3).
function scoreChessMove(mv, checkRecapture) {
    let s = Math.random() * 0.45;
    if (mv.san && mv.san.includes('#')) return 10000;
    if (mv.captured) {
        const gain = chessPieceVal(mv.captured);
        const risk = chessPieceVal(mv.piece);
        // MVV-LVA: prefer capturing higher-value pieces with lower-value ones
        s += gain * 10 - risk * 0.3;
    }
    if (mv.promotion) s += 8 * chessPieceVal(mv.promotion);
    if (mv.san && mv.san.includes('+')) s += 2.5;

    if (checkRecapture && rt.chessInstance) {
        const made = rt.chessInstance.move(mv);
        if (made) {
            try {
                const replies = rt.chessInstance.moves({ verbose: true });
                let maxLoss = 0;
                for (const rep of replies) {
                    if (rep.san && rep.san.includes('#')) { maxLoss = 5000; break; }
                    if (rep.captured && rep.to === mv.to) {
                        const loss = chessPieceVal(mv.piece);
                        if (loss > maxLoss) maxLoss = loss;
                    } else if (rep.captured) {
                        const loss = chessPieceVal(rep.captured);
                        if (loss > maxLoss && loss >= 3) maxLoss = Math.max(maxLoss, loss * 0.65);
                    }
                }
                s -= maxLoss * 8;
            } finally {
                rt.chessInstance.undo();
            }
        }
    }
    return s;
}

export function pickChessMove(moves) {
    if (!moves.length) return null;
    const d = rt.gameState.disposition.mode;
    const skill = rt.gameState.disposition.skill;

    if (d === 'cheat') {
        let best = null, bestScore = -Infinity;
        for (const mv of moves) {
            const s = scoreChessMove(mv, true);
            if (s > bestScore) { bestScore = s; best = mv; }
        }
        return best;
    }

    if (softThrowRoll(0.55)) {
        const quiet = moves.filter(m => !m.captured && !m.san.includes('+') && !m.san.includes('#'));
        const pool = quiet.length ? quiet : moves;
        return pool[Math.floor(Math.random() * pool.length)];
    }

    // Fair (or resisting half of soft-throw): spot mate-in-1 at skill >= 2,
    // use MVV-LVA + 1-ply recapture avoidance at skill >= 3.
    if (skill >= 2) {
        const mate = moves.find(m => m.san && m.san.includes('#'));
        if (mate) return mate;
    }

    const useLookahead = skill >= 3 && Math.random() < (skill / 5.5);
    if (useLookahead || (skill >= 2 && Math.random() < (skill / 5))) {
        const scored = moves.map(mv => ({ mv, s: scoreChessMove(mv, useLookahead) }));
        scored.sort((a, b) => b.s - a.s);
        // Skill 5 picks best; lower skills pick from top few moves for natural play
        const topK = skill >= 5 ? 1 : (skill === 4 ? 2 : 3);
        const pickPool = scored.slice(0, Math.min(topK, scored.length));
        return pickPool[Math.floor(Math.random() * pickPool.length)].mv;
    }

    const captures = moves.filter(m => m.captured);
    if (captures.length && Math.random() < (skill / 6)) {
        return captures[Math.floor(Math.random() * captures.length)];
    }
    return moves[Math.floor(Math.random() * moves.length)];
}

// Update only the .selected class in place when selecting/deselecting a piece (zero redraw)
function syncChessSelection(prevSq, nextSq) {
    if (prevSq) {
        const el = document.querySelector(`#rpg-game-canvas .rpg-chess-square[data-sq="${prevSq}"]`);
        if (el) el.classList.remove('selected');
    }
    if (nextSq) {
        const el = document.querySelector(`#rpg-game-canvas .rpg-chess-square[data-sq="${nextSq}"]`);
        if (el) el.classList.add('selected');
    }
}

export function handleChessClick(squareName) {
    if (rt.gameState.winner || rt.gameState.turn !== 'user') return;
    const piece = rt.chessInstance.get(squareName);

    if (rt.gameState.selectedSquare === null) {
        if (piece && piece.color === 'w') {
            rt.gameState.selectedSquare = squareName;
            syncChessSelection(null, squareName);
        }
    } else {
        const prev = rt.gameState.selectedSquare;
        const move = rt.chessInstance.move({ from: prev, to: squareName, promotion: 'q' });
        if (move) {
            rt.gameState.selectedSquare = null;
            rt.hooks.renderGameArea();
            if (rt.chessInstance.game_over()) { resolveChessWinner(); return; }
            rt.gameState.turn = 'bot';
            setTimeout(guarded(() => {
                const moves = rt.chessInstance.moves({ verbose: true });
                const selectedMove = pickChessMove(moves);
                if (selectedMove) {
                    rt.chessInstance.move(selectedMove);
                    rt.hooks.renderGameArea();
                    if (rt.chessInstance.game_over()) { resolveChessWinner(); return; }
                    rt.gameState.turn = 'user';
                    rt.hooks.generateAiCommentary(`${userName()} moved. You replied with ${selectedMove.san}. Now it's ${userName()}'s turn.`);
                }
            }), 900);
        } else {
            const next = (piece && piece.color === 'w') ? squareName : null;
            rt.gameState.selectedSquare = next;
            syncChessSelection(prev, next);
        }
    }
}

export function resolveChessWinner() {
    if (rt.chessInstance.in_checkmate()) rt.gameState.winner = rt.chessInstance.turn() === 'b' ? 'user' : 'bot';
    else rt.gameState.winner = 'draw';
    rt.hooks.renderGameArea();
    rt.hooks.resolveGame();
}

/* ============================================================
   TIC-TAC-TOE
   ============================================================ */
export function initTicTacToe() {
    rt.gameState.tttBoard = Array(9).fill(null);
    rt.gameState.turn = 'user';
    rt.gameState.winner = null;
    rt.hooks.addGameChatMessage('system', t('ttt_start'));
    rt.hooks.renderGameArea();
}

function tttEmpties(b) {
    const e = [];
    b.forEach((c, i) => { if (!c) e.push(i); });
    return e;
}

function tttWinnerOf(b) {
    const lines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
    for (const [a, c, d] of lines) {
        if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
    }
    if (!b.includes(null)) return 'draw';
    return null;
}

function tttMinimax(b, player) {
    const w = tttWinnerOf(b);
    if (w === 'O') return { score: 10 };
    if (w === 'X') return { score: -10 };
    if (w === 'draw') return { score: 0 };
    const empties = tttEmpties(b);
    if (player === 'O') {
        let best = { score: -Infinity };
        for (const i of empties) {
            b[i] = 'O';
            const r = tttMinimax(b, 'X');
            b[i] = null;
            if (r.score > best.score) best = { score: r.score, index: i };
        }
        return best;
    }
    let best = { score: Infinity };
    for (const i of empties) {
        b[i] = 'X';
        const r = tttMinimax(b, 'O');
        b[i] = null;
        if (r.score < best.score) best = { score: r.score, index: i };
    }
    return best;
}

function findWinningTttMove(symbol) {
    const lines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
    for (const line of lines) {
        const vals = [rt.gameState.tttBoard[line[0]], rt.gameState.tttBoard[line[1]], rt.gameState.tttBoard[line[2]]];
        if (vals.filter(v => v === symbol).length === 2 && vals.indexOf(null) !== -1) return line[vals.indexOf(null)];
    }
    return null;
}

export function pickTttMove() {
    const d = rt.gameState.disposition.mode;
    const b = rt.gameState.tttBoard;
    const empties = tttEmpties(b);
    if (!empties.length) return null;

    if (d === 'cheat') {
        const r = tttMinimax(b, 'O');
        return (r.index !== undefined) ? r.index : empties[0];
    }
    if (softThrowRoll(0.55)) {
        let cand = empties.filter(i => { b[i] = 'O'; const win = tttWinnerOf(b) === 'O'; b[i] = null; return !win; });
        if (!cand.length) cand = empties;
        return cand[Math.floor(Math.random() * cand.length)];
    }
    let mv = findWinningTttMove('O');
    if (mv === null && Math.random() < (rt.gameState.disposition.skill / 5)) mv = findWinningTttMove('X');
    if (mv === null) mv = empties[Math.floor(Math.random() * empties.length)];
    return mv;
}

export function handleTttClick(index) {
    if (rt.gameState.tttBoard[index] || rt.gameState.winner || rt.gameState.turn !== 'user') return;
    rt.gameState.tttBoard[index] = 'X';
    rt.hooks.renderGameArea();
    if (checkTttWinner()) { rt.hooks.resolveGame(); return; }
    rt.gameState.turn = 'bot';
    setTimeout(guarded(async () => {
        const botMove = pickTttMove();
        if (botMove !== null && botMove !== undefined) {
            rt.gameState.tttBoard[botMove] = 'O';
            rt.hooks.renderGameArea();
            if (checkTttWinner()) { rt.hooks.resolveGame(); return; }
            rt.gameState.turn = 'user';
            await rt.hooks.generateAiCommentary(`${userName()} made a move. You placed an 'O'.`);
        } else {
            rt.gameState.winner = 'draw';
            rt.hooks.resolveGame();
        }
    }), 800);
}

function checkTttWinner() {
    const w = tttWinnerOf(rt.gameState.tttBoard);
    if (w === 'X') { rt.gameState.winner = 'user'; return true; }
    if (w === 'O') { rt.gameState.winner = 'bot'; return true; }
    if (w === 'draw') { rt.gameState.winner = 'draw'; return true; }
    return false;
}

/* ============================================================
   BATTLESHIP (6x6)
   ============================================================ */
export function initBattleship() {
    rt.gameState.bsUserGrid = Array(36).fill(null);
    rt.gameState.bsBotGrid = Array(36).fill(null);
    rt.gameState.turn = 'user';
    rt.gameState.winner = null;
    placeShipsRandomly(rt.gameState.bsUserGrid);
    placeShipsRandomly(rt.gameState.bsBotGrid);
    rt.hooks.addGameChatMessage('system', t('bs_start'));
    rt.hooks.renderGameArea();
}

function placeShipsRandomly(grid) {
    const sizes = [3, 2, 1];
    sizes.forEach(size => {
        let placed = false;
        while (!placed) {
            const isH = Math.random() > 0.5;
            let row = Math.floor(Math.random() * 6);
            let col = Math.floor(Math.random() * (6 - size + 1));
            if (!isH) { row = Math.floor(Math.random() * (6 - size + 1)); col = Math.floor(Math.random() * 6); }
            let collision = false;
            for (let i = 0; i < size; i++) {
                const idx = isH ? (row * 6 + col + i) : ((row + i) * 6 + col);
                if (grid[idx] === 'ship') { collision = true; break; }
            }
            if (!collision) {
                for (let i = 0; i < size; i++) {
                    const idx = isH ? (row * 6 + col + i) : ((row + i) * 6 + col);
                    grid[idx] = 'ship';
                }
                placed = true;
            }
        }
    });
}

export async function handleBsClick(index) {
    if (rt.gameState.winner || rt.gameState.turn !== 'user') return;
    if (rt.gameState.bsBotGrid[index] === 'miss' || rt.gameState.bsBotGrid[index] === 'hit') return;
    const hit = rt.gameState.bsBotGrid[index] === 'ship';
    rt.gameState.bsBotGrid[index] = hit ? 'hit' : 'miss';
    rt.hooks.renderGameArea();
    if (hit) {
        if (!rt.gameState.bsBotGrid.includes('ship')) {
            rt.gameState.winner = 'user';
            rt.hooks.resolveGame();
            return;
        }
        await rt.hooks.generateAiCommentary(`${userName()} fired and HIT your ship!`);
    } else {
        rt.gameState.turn = 'bot';
        rt.hooks.addGameChatMessage('system', t('bs_miss_turn', { name: rt.gameState.opponentName }));
        await rt.hooks.generateAiCommentary(`${userName()} fired and MISSED.`);
        setTimeout(guarded(botBsTurn), 1000);
    }
}

export function pickBsMove() {
    const g = rt.gameState.bsUserGrid;
    const d = rt.gameState.disposition.mode;
    const unshot = [];
    g.forEach((c, i) => { if (c !== 'miss' && c !== 'hit') unshot.push(i); });
    if (!unshot.length) return null;

    if (d === 'cheat') {
        const ships = unshot.filter(i => g[i] === 'ship');
        if (ships.length) return ships[Math.floor(Math.random() * ships.length)];
    }
    if (softThrowRoll(0.55)) {
        const water = unshot.filter(i => g[i] === null);
        if (water.length) return water[Math.floor(Math.random() * water.length)];
    }
    const hitCells = [];
    g.forEach((c, i) => { if (c === 'hit') hitCells.push(i); });
    for (const hit of hitCells) {
        const row = Math.floor(hit / 6), col = hit % 6;
        const adj = [];
        if (row > 0) adj.push((row - 1) * 6 + col);
        if (row < 5) adj.push((row + 1) * 6 + col);
        if (col > 0) adj.push(row * 6 + col - 1);
        if (col < 5) adj.push(row * 6 + col + 1);
        const unshotAdj = adj.filter(idx => g[idx] === 'ship' || g[idx] === null);
        if (unshotAdj.length) return unshotAdj[Math.floor(Math.random() * unshotAdj.length)];
    }
    return unshot[Math.floor(Math.random() * unshot.length)];
}

async function botBsTurn() {
    const move = pickBsMove();
    if (move === null) return;
    const hit = rt.gameState.bsUserGrid[move] === 'ship';
    rt.gameState.bsUserGrid[move] = hit ? 'hit' : 'miss';
    rt.hooks.renderGameArea();
    if (hit) {
        rt.hooks.addGameChatMessage('system', t('bs_opp_hit'));
        if (!rt.gameState.bsUserGrid.includes('ship')) {
            rt.gameState.winner = 'bot';
            rt.hooks.resolveGame();
            return;
        }
        await rt.hooks.generateAiCommentary(`You fired and HIT ${userName()}'s ship!`);
        setTimeout(guarded(botBsTurn), 1000);
    } else {
        rt.hooks.addGameChatMessage('system', t('bs_opp_miss'));
        rt.gameState.turn = 'user';
        await rt.hooks.generateAiCommentary('You fired and MISSED.');
    }
}
