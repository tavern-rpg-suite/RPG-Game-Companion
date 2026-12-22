import { characters } from '../../../../script.js';
import { CHESS_PIECE_SYMBOLS, escapeHtml } from './constants.js';
import { rt, t, userName, nextSession, isChatOpen, getCurrentOpponent } from './state.js';
import { determineDisposition, generateAiCommentary } from './api.js';
import {
    initChessGame, handleChessClick,
    initTicTacToe, handleTttClick,
    initBattleship, handleBsClick,
} from './games/board.js';
import {
    handValue, initBlackjack, bjHit, bjStand,
    handName, initPoker, pokerToggleDiscard, pokerConfirmDraw, pokerBet, pokerRespond, pokerNextHand,
    initWhist, whistPlayerPlay,
} from './games/cards.js';
import {
    initRps, rpsPlay,
    initPig, pigRoll, pigBank,
    initBottle, renderBottleArea,
} from './games/party.js';

export function cardHtml(c, hidden, dataIdx = null) {
    if (hidden) return '<div class="rpg-card back"><span>?</span></div>';
    const attr = dataIdx !== null ? ` data-pi="${dataIdx}"` : '';
    return `<div class="rpg-card ${c.red ? 'red' : 'black'}"${attr}><span class="rpg-card-rank">${escapeHtml(c.rank)}</span><span class="rpg-card-suit">${escapeHtml(c.suit)}</span></div>`;
}

function launchByType(type) {
    if (type === 'chess') initChessGame();
    else if (type === 'ttt') initTicTacToe();
    else if (type === 'bs') initBattleship();
    else if (type === 'bj') initBlackjack();
    else if (type === 'rps') initRps();
    else if (type === 'poker') initPoker();
    else if (type === 'pig') initPig();
    else if (type === 'whist') initWhist();
    else if (type === 'bottle') initBottle();
}

export async function startGame(type) {
    const mySess = nextSession();
    rt.gameState.active = true;
    rt.gameState.gameType = type;
    rt.gameState.winner = null;
    rt.gameState.chatLog = [];
    rt.gameState.disposition = { mode: 'fair', skill: 3, reason: '' };

    const canvas = $('#rpg-game-canvas');
    canvas.html(`<div class="rpg-game-loading"><i class="fa-solid fa-circle-notch fa-spin"></i> ${escapeHtml(t('opp_getting_ready'))}</div>`);

    try { await determineDisposition(); } catch (e) { /* keep default fair */ }
    if (mySess !== rt.gameSession || !rt.gameState.active) return;

    launchByType(type);
}

export async function replayGame() {
    const type = rt.gameState.gameType;
    if (!type) return;
    const mySess = nextSession();
    rt.gameState.winner = null;
    rt.gameState.active = true;
    rt.gameState.disposition = { mode: 'fair', skill: 3, reason: '' };

    const canvas = $('#rpg-game-canvas');
    canvas.html(`<div class="rpg-game-loading"><i class="fa-solid fa-circle-notch fa-spin"></i> ${escapeHtml(t('opp_getting_ready'))}</div>`);

    try { await determineDisposition(); } catch (e) { /* keep default fair */ }
    if (mySess !== rt.gameSession || !rt.gameState.active) return;

    launchByType(type);
}

export function resolveGame() {
    let resultText = '';
    if (rt.gameState.winner === 'user') resultText = t('result_win');
    else if (rt.gameState.winner === 'bot') resultText = t('result_lose', { name: rt.gameState.opponentName });
    else resultText = t('result_draw');
    addGameChatMessage('system', resultText);
    $('#rpg-game-summary-btn').fadeIn();
    $('#rpg-replay-btn').fadeIn();
}

export function renderGameArea() {
    const canvas = $('#rpg-game-canvas');
    canvas.empty();

    if (!rt.gameState.active) {
        canvas.html(`
            <div class="rpg-menu-container">
                <div class="rpg-menu-title">${escapeHtml(t('menu_title', { name: rt.gameState.opponentName }))}</div>
                <button class="rpg-game-select-btn" data-game="chess"><i class="fa-solid fa-chess"></i> ${escapeHtml(t('g_chess'))}</button>
                <button class="rpg-game-select-btn" data-game="bj"><i class="fa-solid fa-clone"></i> ${escapeHtml(t('g_bj'))}</button>
                <button class="rpg-game-select-btn" data-game="poker"><i class="fa-solid fa-diamond"></i> ${escapeHtml(t('g_poker'))}</button>
                <button class="rpg-game-select-btn" data-game="whist"><i class="fa-solid fa-heart"></i> ${escapeHtml(t('g_whist'))}</button>
                <button class="rpg-game-select-btn" data-game="bs"><i class="fa-solid fa-anchor"></i> ${escapeHtml(t('g_bs'))}</button>
                <button class="rpg-game-select-btn" data-game="ttt"><i class="fa-solid fa-hashtag"></i> ${escapeHtml(t('g_ttt'))}</button>
                <button class="rpg-game-select-btn" data-game="rps"><i class="fa-solid fa-hand-scissors"></i> ${escapeHtml(t('g_rps'))}</button>
                <button class="rpg-game-select-btn" data-game="pig"><i class="fa-solid fa-dice"></i> ${escapeHtml(t('g_pig'))}</button>
                <button class="rpg-game-select-btn" data-game="bottle"><i class="fa-solid fa-wine-bottle"></i> ${escapeHtml(t('g_bottle'))}</button>
            </div>
        `);
        $('.rpg-game-select-btn[data-game]').on('click', function () { startGame($(this).data('game')); });
        return;
    }

    canvas.append(`
        <button class="rpg-back-btn" id="rpg-back-btn"><i class="fa-solid fa-arrow-left"></i> ${escapeHtml(t('menu'))}</button>
        <button class="rpg-surrender-btn" id="rpg-surrender-btn"><i class="fa-solid fa-flag"></i> ${escapeHtml(t('surrender'))}</button>
    `);
    $('#rpg-back-btn').on('click', () => {
        nextSession();
        rt.gameState.active = false;
        rt.gameState.chatLog = [];
        renderGameArea();
    });
    $('#rpg-surrender-btn').on('click', () => {
        nextSession();
        addGameChatMessage('system', t('surrendered'));
        rt.gameState.active = false;
        rt.gameState.chatLog = [];
        renderGameArea();
    });

    if (rt.gameState.gameType === 'chess' && rt.chessInstance) {
        const board = $('<div class="rpg-chess-board"></div>');
        const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
        const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];
        const squares = [];
        for (let row = 0; row < 8; row++) {
            for (let col = 0; col < 8; col++) {
                const sqName = files[col] + ranks[row];
                const piece = rt.chessInstance.get(sqName);
                const isDark = (row + col) % 2 === 1;
                const isSel = rt.gameState.selectedSquare === sqName;
                let pieceHtml = '';
                if (piece) {
                    const symbol = CHESS_PIECE_SYMBOLS[piece.color === 'w' ? piece.type.toUpperCase() : piece.type];
                    pieceHtml = `<span class="rpg-chess-piece ${piece.color === 'w' ? 'white' : 'black'}">${symbol}</span>`;
                }
                squares.push(`<div class="rpg-chess-square ${isDark ? 'dark' : 'light'} ${isSel ? 'selected' : ''}" data-sq="${sqName}">${pieceHtml}</div>`);
            }
        }
        board.html(squares.join(''));
        board.on('click', '.rpg-chess-square', function () {
            handleChessClick(this.dataset.sq);
        });
        canvas.append(board);
    } else if (rt.gameState.gameType === 'ttt') {
        const grid = $('<div class="rpg-ttt-grid"></div>');
        grid.html(rt.gameState.tttBoard.map((cell, i) =>
            `<div class="rpg-ttt-cell ${cell ? 'taken ' + cell.toLowerCase() : ''}" data-ttt="${i}">${cell || ''}</div>`
        ).join(''));
        grid.on('click', '.rpg-ttt-cell', function () {
            handleTttClick(parseInt(this.dataset.ttt, 10));
        });
        canvas.append(grid);
    } else if (rt.gameState.gameType === 'bs') {
        const container = $('<div class="rpg-bs-container"></div>');
        const grids = $('<div class="rpg-bs-grids"></div>');
        const userGrid = $(`<div class="rpg-bs-grid-wrapper"><div class="rpg-bs-grid-title">${escapeHtml(t('your_fleet'))}</div><div class="rpg-bs-grid"></div></div>`);
        userGrid.find('.rpg-bs-grid').html(
            rt.gameState.bsUserGrid.map(cell => `<div class="rpg-bs-cell ${cell || ''}"></div>`).join('')
        );
        const botGrid = $(`<div class="rpg-bs-grid-wrapper"><div class="rpg-bs-grid-title">${escapeHtml(t('enemy_grid'))}</div><div class="rpg-bs-grid"></div></div>`);
        const botCells = botGrid.find('.rpg-bs-grid');
        botCells.html(rt.gameState.bsBotGrid.map((cell, i) =>
            `<div class="rpg-bs-cell ${cell === 'miss' || cell === 'hit' ? cell : ''}" data-bs="${i}"></div>`
        ).join(''));
        botCells.on('click', '.rpg-bs-cell', function () {
            handleBsClick(parseInt(this.dataset.bs, 10));
        });
        grids.append(userGrid).append(botGrid);
        container.append(grids);
        canvas.append(container);
    } else if (rt.gameState.gameType === 'bj') {
        const hideHole = rt.gameState.blackjackPhase === 'player';
        const pv = handValue(rt.gameState.playerCards);
        const dvShown = hideHole ? `${handValue([rt.gameState.dealerCards[0]])} + ?` : handValue(rt.gameState.dealerCards);
        const wrap = $('<div class="rpg-bj-wrap"></div>');
        wrap.append(`
            <div class="rpg-bj-side">
                <div class="rpg-bj-label">${escapeHtml(rt.gameState.opponentName)} · <b>${dvShown}</b></div>
                <div class="rpg-bj-cards">${rt.gameState.dealerCards.map((c, i) => cardHtml(c, hideHole && i > 0)).join('')}</div>
            </div>
            <div class="rpg-bj-side">
                <div class="rpg-bj-label">${escapeHtml(t('you'))} · <b>${pv}</b></div>
                <div class="rpg-bj-cards">${rt.gameState.playerCards.map(c => cardHtml(c, false)).join('')}</div>
            </div>
        `);
        if (rt.gameState.blackjackPhase === 'player' && !rt.gameState.winner) {
            wrap.append(`
                <div class="rpg-bj-controls">
                    <button class="rpg-game-action-btn" id="rpg-bj-hit"><i class="fa-solid fa-plus"></i> ${escapeHtml(t('hit'))}</button>
                    <button class="rpg-game-action-btn alt" id="rpg-bj-stand"><i class="fa-solid fa-hand"></i> ${escapeHtml(t('stand'))}</button>
                </div>
            `);
        }
        canvas.append(wrap);
        $('#rpg-bj-hit').on('click', bjHit);
        $('#rpg-bj-stand').on('click', bjStand);
    } else if (rt.gameState.gameType === 'rps') {
        const wrap = $('<div class="rpg-rps-wrap"></div>');
        wrap.append(`<div class="rpg-rps-score">${escapeHtml(t('you'))} <b>${rt.gameState.rpsPlayerScore}</b> : <b>${rt.gameState.rpsBotScore}</b> ${escapeHtml(rt.gameState.opponentName)}</div>`);
        if (rt.gameState.rpsLast) wrap.append(`<div class="rpg-rps-last">${escapeHtml(rt.gameState.rpsLast)}</div>`);
        if (!rt.gameState.winner) {
            wrap.append(`
                <div class="rpg-rps-choices">
                    <button class="rpg-rps-btn" data-c="rock" title="${escapeHtml(t('rps_rock'))}">✊</button>
                    <button class="rpg-rps-btn" data-c="paper" title="${escapeHtml(t('rps_paper'))}">✋</button>
                    <button class="rpg-rps-btn" data-c="scissors" title="${escapeHtml(t('rps_scissors'))}">✌️</button>
                </div>
            `);
        }
        canvas.append(wrap);
        $('.rpg-rps-btn').on('click', function () { rpsPlay($(this).data('c')); });
    } else if (rt.gameState.gameType === 'poker') {
        const p = rt.gameState.poker;
        const reveal = p.revealed || p.phase === 'showdown' || p.phase === 'result';
        const wrap = $('<div class="rpg-poker-wrap"></div>');
        wrap.append(`
            <div class="rpg-poker-side">
                <div class="rpg-poker-label">${escapeHtml(rt.gameState.opponentName)} · 🪙 ${p.botChips}${reveal ? ` · ${escapeHtml(handName(p.botHand))}` : ''}</div>
                <div class="rpg-bj-cards">${p.botHand.map(c => cardHtml(c, !reveal)).join('')}</div>
            </div>
            <div class="rpg-poker-pot">${escapeHtml(t('poker_pot'))}: 🪙 ${p.pot}</div>
        `);
        if (p.handResult) wrap.append(`<div class="rpg-poker-result">${escapeHtml(p.handResult)}</div>`);
        const phand = $(`<div class="rpg-poker-side"><div class="rpg-poker-label">${escapeHtml(t('you'))} · 🪙 ${p.playerChips}${reveal ? ` · ${escapeHtml(handName(p.playerHand))}` : ''}</div></div>`);
        const pcards = $('<div class="rpg-bj-cards rpg-poker-player-cards"></div>');
        p.playerHand.forEach((c, i) => {
            const el = $(cardHtml(c, false, i));
            if (p.phase === 'draw') {
                el.addClass('selectable');
                if (p.selected.includes(i)) el.addClass('discard');
                el.on('click', function () { pokerToggleDiscard(i, this); });
            }
            pcards.append(el);
        });
        phand.append(pcards);
        wrap.append(phand);
        const ctrl = $('<div class="rpg-bj-controls"></div>');
        if (p.phase === 'draw') {
            ctrl.append(`<button class="rpg-game-action-btn" id="rpg-poker-draw"><i class="fa-solid fa-right-left"></i> ${escapeHtml(t('exchange'))} (${p.selected.length})</button>`);
        } else if (p.phase === 'p_bet') {
            ctrl.append(`<button class="rpg-game-action-btn alt" id="rpg-poker-check"><i class="fa-solid fa-hand"></i> ${escapeHtml(t('check'))}</button>`);
            ctrl.append(`<button class="rpg-game-action-btn" id="rpg-poker-bet"><i class="fa-solid fa-coins"></i> ${escapeHtml(t('bet'))} 10</button>`);
        } else if (p.phase === 'p_respond') {
            ctrl.append(`<button class="rpg-game-action-btn" id="rpg-poker-call"><i class="fa-solid fa-check"></i> ${escapeHtml(t('call'))} ${p.callAmount}</button>`);
            ctrl.append(`<button class="rpg-game-action-btn alt" id="rpg-poker-fold"><i class="fa-solid fa-xmark"></i> ${escapeHtml(t('fold'))}</button>`);
        } else if (p.phase === 'result' && !rt.gameState.winner) {
            ctrl.append(`<button class="rpg-game-action-btn" id="rpg-poker-next"><i class="fa-solid fa-forward"></i> ${escapeHtml(t('next_hand'))}</button>`);
        }
        wrap.append(ctrl);
        canvas.append(wrap);
        $('#rpg-poker-draw').on('click', pokerConfirmDraw);
        $('#rpg-poker-check').on('click', () => pokerBet('check'));
        $('#rpg-poker-bet').on('click', () => pokerBet('bet'));
        $('#rpg-poker-call').on('click', () => pokerRespond('call'));
        $('#rpg-poker-fold').on('click', () => pokerRespond('fold'));
        $('#rpg-poker-next').on('click', pokerNextHand);
    } else if (rt.gameState.gameType === 'pig') {
        const pig = rt.gameState.pig;
        const dieFaces = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
        const wrap = $('<div class="rpg-pig-wrap"></div>');
        wrap.append(`
            <div class="rpg-pig-scores">
                <span class="${pig.phase === 'player' ? 'turn' : ''}">${escapeHtml(t('you'))} · <b>${pig.playerScore}</b></span>
                <span class="rpg-pig-target">${escapeHtml(t('pig_to', { target: pig.target }))}</span>
                <span class="${pig.phase === 'bot' ? 'turn' : ''}">${escapeHtml(rt.gameState.opponentName)} · <b>${pig.botScore}</b></span>
            </div>
            <div class="rpg-pig-die">${pig.lastRoll ? dieFaces[pig.lastRoll] : '🎲'}</div>
            <div class="rpg-pig-turn">${escapeHtml(t('this_turn'))}: <b>${pig.turnTotal}</b></div>
        `);
        if (pig.message) wrap.append(`<div class="rpg-pig-msg">${escapeHtml(pig.message)}</div>`);
        if (pig.phase === 'player' && !rt.gameState.winner) {
            wrap.append(`
                <div class="rpg-bj-controls">
                    <button class="rpg-game-action-btn" id="rpg-pig-roll"><i class="fa-solid fa-dice"></i> ${escapeHtml(t('roll'))}</button>
                    <button class="rpg-game-action-btn alt" id="rpg-pig-bank"><i class="fa-solid fa-vault"></i> ${escapeHtml(t('bank'))} (${pig.turnTotal})</button>
                </div>
            `);
        }
        canvas.append(wrap);
        $('#rpg-pig-roll').on('click', pigRoll);
        $('#rpg-pig-bank').on('click', pigBank);
    } else if (rt.gameState.gameType === 'whist') {
        const w = rt.gameState.whist;
        const redSuit = (s) => (s === '♥' || s === '♦') ? 'red' : '';
        const wrap = $('<div class="rpg-whist-wrap"></div>');
        wrap.append(`<div class="rpg-whist-info">${escapeHtml(t('trump'))}: <b class="${redSuit(w.trump)}">${w.trump}</b> &nbsp;·&nbsp; ${escapeHtml(t('tricks'))} — ${escapeHtml(t('you'))} <b>${w.playerTricks}</b> : <b>${w.botTricks}</b> ${escapeHtml(rt.gameState.opponentName)}</div>`);
        wrap.append(`<div class="rpg-whist-bothand">${w.botHand.map(() => '<div class="rpg-card back mini"><span>?</span></div>').join('')}</div>`);
        const tbl = $('<div class="rpg-whist-table"></div>');
        tbl.append(`<div class="rpg-whist-slot">${w.table.bot ? cardHtml(w.table.bot, false) : '<div class="rpg-card empty"></div>'}</div>`);
        tbl.append(`<div class="rpg-whist-slot">${w.table.user ? cardHtml(w.table.user, false) : '<div class="rpg-card empty"></div>'}</div>`);
        wrap.append(tbl);
        if (w.message) wrap.append(`<div class="rpg-whist-msg">${escapeHtml(w.message)}</div>`);
        const phand = $('<div class="rpg-whist-hand"></div>');
        const isFollower = w.table.bot !== null;
        const mustFollow = isFollower && w.playerHand.some(c => c.suit === w.ledSuit);
        w.playerHand.forEach((c, i) => {
            const el = $(cardHtml(c, false));
            const legal = !mustFollow || c.suit === w.ledSuit;
            if (w.turn === 'user' && !rt.gameState.winner && legal) {
                el.addClass('selectable');
                el.on('click', () => whistPlayerPlay(i));
            } else if (w.turn === 'user' && !legal) {
                el.addClass('disabled');
            }
            phand.append(el);
        });
        wrap.append(phand);
        canvas.append(wrap);
    } else if (rt.gameState.gameType === 'bottle') {
        renderBottleArea(canvas);
    }

    canvas.append(`
        <button class="rpg-summary-btn" id="rpg-game-summary-btn">${escapeHtml(t('send_result'))}</button>
        <button class="rpg-summary-btn" id="rpg-replay-btn" style="bottom: 56px; background: linear-gradient(180deg,#6b5077,#54395f); display: none;"><i class="fa-solid fa-rotate-left"></i> ${escapeHtml(t('play_again'))}</button>
    `);
    $('#rpg-game-summary-btn').on('click', injectGameSummaryToChat);
    $('#rpg-replay-btn').on('click', replayGame);

    if (rt.gameState.winner) {
        $('#rpg-game-summary-btn').show();
        $('#rpg-replay-btn').show();
    }
}

export function renderGameModal() {
    let modal = $('#rpg-game-modal');
    if (modal.length === 0) {
        const char = characters.find(c => c.name === rt.gameState.opponentName);
        const avatarUrl = (char && char.avatar) ? `/characters/${encodeURIComponent(char.avatar)}` : '';
        const name = rt.gameState.opponentName;
        $('body').append(`
            <div id="rpg-game-modal">
                <div class="rpg-game-header" id="rpg-game-drag">
                    <span><i class="fa-solid fa-dice"></i> ${escapeHtml(t('game_table'))}</span>
                    <i class="fa-solid fa-xmark rpg-game-close"></i>
                </div>
                <div class="rpg-game-body">
                    <div class="rpg-game-area" id="rpg-game-canvas"></div>
                    <div class="rpg-game-sidebar">
                        <div class="rpg-game-opponent">
                            <img src="${escapeHtml(avatarUrl)}" class="rpg-game-opp-avatar" alt="" onerror="this.style.display='none'">
                            <div>
                                <div class="rpg-game-opp-name" id="rpg-game-opp-name">${escapeHtml(name)}</div>
                                <div class="rpg-game-opp-status">${escapeHtml(t('at_table'))}</div>
                            </div>
                        </div>
                        <div class="rpg-game-chat" id="rpg-game-chat-log"></div>
                        <div class="rpg-game-input-container">
                            <input type="text" class="rpg-game-input" id="rpg-game-input-field" placeholder="${escapeHtml(t('say_something'))}">
                            <button class="rpg-game-send" id="rpg-game-send-btn"><i class="fa-solid fa-paper-plane"></i></button>
                        </div>
                    </div>
                </div>
            </div>
        `);
        modal = $('#rpg-game-modal');
        makeModalDraggable(document.getElementById('rpg-game-modal'), document.getElementById('rpg-game-drag'));
    }
    modal = $('#rpg-game-modal');
    const oppChar = characters.find(c => c.name === rt.gameState.opponentName);
    const oppAvatar = (oppChar && oppChar.avatar) ? `/characters/${encodeURIComponent(oppChar.avatar)}` : '';
    $('#rpg-game-opp-name').text(rt.gameState.opponentName);
    const $oppImg = modal.find('.rpg-game-opp-avatar');
    if (oppAvatar) { $oppImg.attr('src', oppAvatar).show(); } else { $oppImg.hide(); }

    const logEl = $('#rpg-game-chat-log');
    if (logEl.length && logEl.children().length === 0 && rt.gameState.chatLog.length) {
        rt.gameState.chatLog.forEach(m => {
            const msgClass = m.sender === 'system' ? 'system' : (m.sender === 'user' ? 'user' : 'bot');
            const label = (m.sender === 'bot' && m.who && rt.gameState.gameType === 'bottle') ? `<b>${escapeHtml(m.who)}:</b> ` : '';
            logEl.append(`<div class="rpg-gmsg ${msgClass}">${label}${escapeHtml(m.text)}</div>`);
        });
        logEl.scrollTop(logEl[0].scrollHeight);
    }
    $('.rpg-game-close').off('click').on('click', () => modal.removeClass('visible'));
    $('#rpg-game-send-btn').off('click').on('click', sendGameMessage);
    $('#rpg-game-input-field').off('keypress').on('keypress', (e) => { if (e.which === 13) sendGameMessage(); });
    renderGameArea();
}

export function makeModalDraggable(elmnt, handle) {
    if (!handle) return;
    handle.onmousedown = (e) => {
        if (e.target.closest('.rpg-game-close')) return;
        e.preventDefault();
        const rect = elmnt.getBoundingClientRect();
        const shiftX = e.clientX - rect.left;
        const shiftY = e.clientY - rect.top;
        let x = rect.left, y = rect.top, queued = false;
        const paint = () => {
            queued = false;
            elmnt.style.left = x + 'px';
            elmnt.style.top = y + 'px';
        };
        elmnt.style.left = rect.left + 'px';
        elmnt.style.top = rect.top + 'px';
        const onMove = (ev) => {
            ev.preventDefault();
            x = ev.clientX - shiftX;
            y = ev.clientY - shiftY;
            if (!queued) { queued = true; requestAnimationFrame(paint); }
        };
        const onUp = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            paint();
        };
        document.addEventListener('mousemove', onMove, { passive: false });
        document.addEventListener('mouseup', onUp);
    };
}

export function addGameChatMessage(sender, text, who) {
    rt.gameState.chatLog.push({ sender, text, who: who || null });
    const log = $('#rpg-game-chat-log');
    if (log.length > 0) {
        const msgClass = sender === 'system' ? 'system' : (sender === 'user' ? 'user' : (sender === 'typing' ? 'bot rpg-typing' : 'bot'));
        const label = (sender === 'bot' && who && rt.gameState.gameType === 'bottle') ? `<b>${escapeHtml(who)}:</b> ` : '';
        log.append(`<div class="rpg-gmsg ${msgClass}">${label}${escapeHtml(text)}</div>`);
        log.scrollTop(log[0].scrollHeight);
    }
}

export function removeTypingIndicator() {
    $('.rpg-gmsg.rpg-typing').remove();
    rt.gameState.chatLog = rt.gameState.chatLog.filter(m => m.sender !== 'typing');
}

export async function sendGameMessage() {
    const input = $('#rpg-game-input-field');
    const text = String(input.val() || '').trim();
    if (!text) return;
    input.val('');
    addGameChatMessage('user', text);
    await generateAiCommentary(`${userName()} said in game chat: "${text}"`, true);
}

export function injectGameSummaryToChat() {
    const charName = (rt.gameState.gameType === 'bottle' && rt.gameState.bottle)
        ? rt.gameState.bottle.players.filter(p => !p.isUser).map(p => p.name).join(', ')
        : rt.gameState.opponentName;
    const gameName = t('gn_' + rt.gameState.gameType);
    let resultWord = t('res_draw');
    if (rt.gameState.winner === 'user') resultWord = t('res_user');
    if (rt.gameState.winner === 'bot') resultWord = t('res_bot', { name: charName });
    const dialogue = rt.gameState.chatLog
        .filter(m => m.sender === 'user' || m.sender === 'bot')
        .map(m => m.sender === 'user' ? `${userName()}: ${m.text}` : `${m.who || charName}: ${m.text}`)
        .join('\n');
    let summaryText = t('summary_line', { user: userName(), char: charName, game: gameName, result: resultWord });
    if (dialogue) summaryText += `\n\n${dialogue}`;
    const cur = $('#send_textarea').val();
    $('#send_textarea').val((cur ? cur + '\n\n' : '') + summaryText).trigger('input');
    $('#rpg-game-modal').removeClass('visible');
    nextSession();
    rt.gameState.active = false;
    rt.gameState.chatLog = [];
    toastr.success(t('result_added'));
}

export function initUI() {
    let container = $('#rpg-buttons-container');
    if (container.length === 0) {
        container = $('<div id="rpg-buttons-container" style="position:fixed; bottom:20px; right:20px; display:flex; gap:15px; z-index:3000;"></div>');
        $('body').append(container);
    }
    let btn = $('#rpg-game-btn');
    if (btn.length === 0) {
        btn = $('<div class="rpg-floating-btn" id="rpg-game-btn" style="position:static; width:50px; height:50px; margin:0; display:flex;"><i class="fa-solid fa-gamepad"></i></div>');
        container.prepend(btn);
    }
    btn.attr('title', t('btn_games'));
    $('#rpg-game-btn-standalone').remove();
    if (!rt.settings.enabled || !isChatOpen()) { btn.hide(); return; }
    btn.show();
    btn.off('click').on('click', () => {
        if (!rt.gameState.active) {
            rt.gameState.opponentName = getCurrentOpponent().name;
            rt.gameState.chatLog = [];
        }
        renderGameModal();
        $('#rpg-game-modal').toggleClass('visible');
    });
}
