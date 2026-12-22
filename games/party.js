import { getContext } from '../../../../extensions.js';
import { characters } from '../../../../../script.js';
import { TABLE_TOKENS, escapeHtml } from '../constants.js';
import { rt, t, langName, userName, nextSession, guarded, softThrowRoll } from '../state.js';
import { callApi } from '../api.js';
import { bottleDarePrompt } from '../prompts.js';

/* ============================================================
   ROCK-PAPER-SCISSORS (first to 3 wins)
   ============================================================ */
export function initRps() {
    rt.gameState.rpsPlayerScore = 0;
    rt.gameState.rpsBotScore = 0;
    rt.gameState.rpsLast = null;
    rt.gameState.winner = null;
    rt.hooks.addGameChatMessage('system', t('rps_start', { name: rt.gameState.opponentName }));
    rt.hooks.renderGameArea();
}

export async function rpsPlay(choice) {
    if (rt.gameState.winner) return;
    const beats = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
    const losesTo = { rock: 'paper', paper: 'scissors', scissors: 'rock' };
    const names = { rock: t('rps_rock'), paper: t('rps_paper'), scissors: t('rps_scissors') };
    const emo = { rock: '✊', paper: '✋', scissors: '✌️' };
    const d = rt.gameState.disposition.mode;

    let bot;
    if (d === 'cheat') bot = losesTo[choice];
    else if (softThrowRoll(0.5)) bot = beats[choice];
    else bot = ['rock', 'paper', 'scissors'][Math.floor(Math.random() * 3)];

    let res;
    if (choice === bot) res = t('rps_tied');
    else if (beats[choice] === bot) { res = t('rps_won'); rt.gameState.rpsPlayerScore++; }
    else { res = t('rps_lost', { name: rt.gameState.opponentName }); rt.gameState.rpsBotScore++; }

    rt.gameState.rpsLast = `${t('you')}: ${emo[choice]} ${names[choice]} · ${rt.gameState.opponentName}: ${emo[bot]} ${names[bot]} — ${res}`;

    if (rt.gameState.rpsPlayerScore >= 3) rt.gameState.winner = 'user';
    else if (rt.gameState.rpsBotScore >= 3) rt.gameState.winner = 'bot';

    rt.hooks.renderGameArea();
    if (rt.gameState.winner) rt.hooks.resolveGame();
    else await rt.hooks.generateAiCommentary(`Rock-paper-scissors round: ${userName()} chose ${choice}, you chose ${bot}. ${res} Score ${userName()} ${rt.gameState.rpsPlayerScore} : ${rt.gameState.rpsBotScore} you.`);
}

/* ============================================================
   DICE "PIG" (to 50)
   ============================================================ */
export function initPig() {
    rt.gameState.pig = { phase: 'player', playerScore: 0, botScore: 0, turnTotal: 0, lastRoll: null, message: '', target: 50 };
    rt.gameState.winner = null;
    rt.hooks.addGameChatMessage('system', t('pig_start', { name: rt.gameState.opponentName }));
    rt.hooks.renderGameArea();
}

export function pigRoll() {
    const pig = rt.gameState.pig;
    if (pig.phase !== 'player' || rt.gameState.winner) return;
    const roll = 1 + Math.floor(Math.random() * 6);
    pig.lastRoll = roll;
    if (roll === 1) {
        pig.turnTotal = 0;
        pig.message = t('pig_you_one');
        pig.phase = 'bot';
        rt.hooks.renderGameArea();
        setTimeout(guarded(botPigTurn), 900);
    } else {
        pig.turnTotal += roll;
        pig.message = t('pig_you_roll', { roll, total: pig.turnTotal });
        rt.hooks.renderGameArea();
    }
}

export function pigBank() {
    const pig = rt.gameState.pig;
    if (pig.phase !== 'player' || rt.gameState.winner || pig.turnTotal === 0) return;
    pig.playerScore += pig.turnTotal;
    pig.message = t('pig_you_bank', { total: pig.turnTotal });
    pig.turnTotal = 0;
    pig.lastRoll = null;
    if (pig.playerScore >= pig.target) {
        rt.gameState.winner = 'user';
        pig.phase = 'over';
        rt.hooks.renderGameArea();
        rt.hooks.resolveGame();
        return;
    }
    pig.phase = 'bot';
    rt.hooks.renderGameArea();
    setTimeout(guarded(botPigTurn), 800);
}

function botRollDie() {
    const d = rt.gameState.disposition.mode;
    if (d === 'cheat') return 2 + Math.floor(Math.random() * 5);
    if (d === 'throw') return (Math.random() < 0.30) ? 1 : (2 + Math.floor(Math.random() * 5));
    return 1 + Math.floor(Math.random() * 6);
}

function botShouldBank() {
    const pig = rt.gameState.pig;
    const d = rt.gameState.disposition.mode;
    if (pig.botScore + pig.turnTotal >= pig.target) return true;
    if (d === 'throw') return pig.turnTotal >= 20 && Math.random() < 0.45;
    if (d === 'cheat') return pig.turnTotal >= 24;
    return pig.turnTotal >= (14 + rt.gameState.disposition.skill * 2);
}

function botPigTurn() {
    const pig = rt.gameState.pig;
    pig.phase = 'bot';
    pig.turnTotal = 0;
    pig.message = t('pig_opp_pickup', { name: rt.gameState.opponentName });
    rt.hooks.renderGameArea();
    setTimeout(guarded(botPigStep), 700);
}

function botPigStep() {
    const pig = rt.gameState.pig;
    if (pig.phase !== 'bot' || rt.gameState.winner) return;
    if (pig.turnTotal > 0 && botShouldBank()) {
        pig.botScore += pig.turnTotal;
        pig.message = t('pig_opp_bank', { name: rt.gameState.opponentName, total: pig.turnTotal });
        pig.turnTotal = 0;
        pig.lastRoll = null;
        rt.hooks.renderGameArea();
        if (pig.botScore >= pig.target) {
            rt.gameState.winner = 'bot';
            pig.phase = 'over';
            rt.hooks.renderGameArea();
            rt.hooks.resolveGame();
            rt.hooks.generateAiCommentary(`You reached ${pig.target} and won the dice game (Pig).`, true);
            return;
        }
        pig.phase = 'player';
        rt.hooks.renderGameArea();
        return;
    }
    const roll = botRollDie();
    pig.lastRoll = roll;
    if (roll === 1) {
        pig.turnTotal = 0;
        pig.message = t('pig_opp_one', { name: rt.gameState.opponentName });
        rt.hooks.renderGameArea();
        pig.phase = 'player';
        setTimeout(guarded(() => rt.hooks.renderGameArea()), 400);
        rt.hooks.generateAiCommentary("You rolled a 1 in the dice game and lost your turn's points.");
        return;
    }
    pig.turnTotal += roll;
    pig.message = t('pig_opp_roll', { name: rt.gameState.opponentName, roll, total: pig.turnTotal });
    rt.hooks.renderGameArea();
    setTimeout(guarded(botPigStep), 850);
}

/* ============================================================
   SPIN THE BOTTLE
   ============================================================ */
function groupAiNames() {
    const ctx = getContext();
    const seen = new Set();
    if (ctx.groupId) {
        const groups = ctx.groups || (typeof window !== 'undefined' && window.groups) || [];
        const g = (groups || []).find(x => String(x.id) === String(ctx.groupId));
        if (g && Array.isArray(g.members)) {
            g.members.forEach(m => {
                const ch = characters.find(c => c.avatar === m) || characters.find(c => c.name === m);
                if (ch && ch.name) seen.add(ch.name);
            });
        }
    }
    (ctx.chat || []).forEach(m => {
        if (!m.is_user && !m.is_system && m.name && characters.some(c => c.name === m.name)) seen.add(m.name);
    });
    if (rt.gameState.opponentName) seen.add(rt.gameState.opponentName);
    return [...seen];
}

export function initBottle() {
    const ctx = getContext();
    const cands = groupAiNames();
    if (ctx.groupId && cands.length > 1) { renderBottlePicker(cands); return; }
    bottleStart([rt.gameState.opponentName]);
}

function renderBottlePicker(cands) {
    const canvas = $('#rpg-game-canvas');
    canvas.empty();
    canvas.append(`<button class="rpg-back-btn" id="rpg-bt-back"><i class="fa-solid fa-arrow-left"></i> ${escapeHtml(t('menu'))}</button>`);
    $('#rpg-bt-back').on('click', () => {
        nextSession();
        rt.gameState.active = false;
        rt.gameState.chatLog = [];
        rt.hooks.renderGameArea();
    });
    const wrap = $('<div class="rpg-menu-container"></div>');
    wrap.append(`<div class="rpg-menu-title">${escapeHtml(t('bt_pick_title'))}</div><div class="rpg-bt-hint">${escapeHtml(t('bt_pick_hint'))}</div>`);
    cands.forEach((n, i) => wrap.append(`<label class="rpg-bt-cand"><input type="checkbox" data-i="${i}" ${n === rt.gameState.opponentName ? 'checked' : ''}> ${escapeHtml(n)}</label>`));
    wrap.append(`<button class="rpg-game-select-btn" id="rpg-bt-start"><i class="fa-solid fa-play"></i> ${escapeHtml(t('bt_start'))}</button>`);
    canvas.append(wrap);
    $('#rpg-bt-start').on('click', () => {
        const chosen = [];
        wrap.find('input:checked').each(function () {
            const n = cands[parseInt($(this).data('i'), 10)];
            if (n) chosen.push(n);
        });
        if (!chosen.length) chosen.push(rt.gameState.opponentName);
        bottleStart(chosen.slice(0, 5));
    });
}

function bottleStart(aiNames) {
    nextSession();
    const players = [{ name: userName(), isUser: true, token: TABLE_TOKENS[0] }];
    aiNames.slice(0, 5).forEach((n, i) => players.push({ name: n, isUser: false, token: TABLE_TOKENS[(i + 1) % TABLE_TOKENS.length] }));
    rt.gameState.bottle = {
        players, turn: 0, mode: 'mix', phase: 'idle', target: null,
        task: '', dare: '', kind: null, angle: 0, round: 0, manual: false, editing: false,
    };
    rt.gameState.winner = null;
    rt.hooks.renderGameArea();
}

function bottleSpin() {
    const b = rt.gameState.bottle;
    if (!b || b.phase !== 'idle' || rt.gameState.winner) return;
    const spinner = b.players[b.turn];
    b.round++;
    const others = b.players.map((p, i) => i).filter(i => i !== b.turn);
    const targetIdx = others[Math.floor(Math.random() * others.length)];
    b.target = targetIdx;
    const n = b.players.length;
    const targetAngle = -90 + targetIdx * (360 / n);
    b.angle = (b.angle || 0) + 1080 + ((targetAngle - ((b.angle || 0) % 360)) + 360) % 360 + (Math.random() * 18 - 9);
    b.phase = 'spinning';
    b.task = '';
    b.dare = '';
    b.kind = null;
    b.manual = false;
    b.editing = false;
    rt.hooks.addGameChatMessage('system', t('bt_spinning', { name: spinner.name }));
    rt.hooks.renderGameArea();
    setTimeout(guarded(bottleResolve), 1800);
}

function bottleResolve() {
    const b = rt.gameState.bottle;
    if (!b || b.phase !== 'spinning') return;
    const spinner = b.players[b.turn], target = b.players[b.target];
    b.phase = 'result';
    b.reaction = null;
    rt.hooks.addGameChatMessage('system', t('bt_points', { target: target.name }));
    b.kind = b.mode === 'mix' ? (Math.random() < 0.5 ? 'kiss' : 'wish') : b.mode;
    if (b.kind === 'kiss') {
        b.task = t('bt_task_kiss', { spinner: spinner.name, target: target.name });
        rt.hooks.addGameChatMessage('system', b.task);
        bottleReactions(spinner, target);
        rt.hooks.renderGameArea();
    } else {
        b.task = '';
        b.dare = '';
        b.manual = false;
        b.editing = true;
        rt.hooks.renderGameArea();
        const ta = document.getElementById('rpg-bt-own-text');
        if (ta) ta.focus();
    }
}

async function bottleMakeDare() {
    const b = rt.gameState.bottle;
    const myRound = b.round;
    const spinner = b.players[b.turn], target = b.players[b.target];
    let dare = '';
    try {
        const context = getContext();
        const num = Math.min(rt.settings.contextMessages || 10, context.chat.length);
        const recent = context.chat.slice(-num).filter(m => !m.is_system).map(m => `${m.name}: ${m.mes}`).join('\n').slice(-1500);
        const sys = bottleDarePrompt(spinner.name, target.name, recent, langName());
        const raw = await callApi([{ role: 'system', content: sys }], { json: true, maxTokens: 120 });
        const m = raw.match(/\{[\s\S]*\}/);
        const res = JSON.parse(m ? m[0] : raw);
        dare = String((res && res.dare) || '').trim().slice(0, 180);
    } catch (e) {
        console.error('[RPG Game] dare error:', e);
    }
    if (!rt.gameState.active || rt.gameState.gameType !== 'bottle' || !rt.gameState.bottle || rt.gameState.bottle.round !== myRound) return;
    if (rt.gameState.bottle.manual) return;
    if (!dare) dare = t('bt_task_kiss', { spinner: spinner.name, target: target.name });
    b.dare = dare;
    b.reaction = null;
    b.task = t('bt_task_wish', { spinner: spinner.name, target: target.name, dare });
    rt.hooks.addGameChatMessage('system', b.task);
    bottleReactions(spinner, target);
    rt.hooks.renderGameArea();
}

async function bottleReactions(spinner, target) {
    const b = rt.gameState.bottle;
    const myRound = b.round;
    const what = b.kind === 'kiss' ? 'a kiss' : `the dare: "${b.dare || '…'}"`;
    let who = null, text = null;
    if (!target.isUser) {
        who = target.name;
        text = await rt.hooks.generateAiCommentary(`In spin-the-bottle, ${spinner.name}'s bottle just pointed at YOU. The task is ${what}. One short in-character reaction (blush, tease, bravado — whatever fits you).`, true, target.name);
    } else if (!spinner.isUser) {
        who = spinner.name;
        text = await rt.hooks.generateAiCommentary(`In spin-the-bottle, YOUR bottle just pointed at ${target.name}. The task is ${what}. One short in-character line to them.`, true, spinner.name);
    }
    if (!text) return;
    const bb = rt.gameState.bottle;
    if (!rt.gameState.active || rt.gameState.gameType !== 'bottle' || !bb || bb.round !== myRound) return;
    bb.reaction = { who, text: String(text).trim() };
}

function bottleInsertScene() {
    const b = rt.gameState.bottle;
    if (!b || b.phase !== 'result') return;
    const spinner = b.players[b.turn], target = b.players[b.target];
    let line = b.kind === 'kiss'
        ? t('bt_line_kiss', { spinner: spinner.name, target: target.name })
        : t('bt_line_wish', { spinner: spinner.name, target: target.name, dare: b.dare || '…' });
    if (b.reaction && b.reaction.text) line += `\n${b.reaction.who}: «${b.reaction.text}»`;
    const cur = $('#send_textarea').val();
    $('#send_textarea').val((cur ? cur + '\n\n' : '') + line).trigger('input');
    toastr.success(t('bt_inserted'));
}

function bottleNext() {
    const b = rt.gameState.bottle;
    if (!b || b.phase !== 'result') return;
    b.turn = (b.turn + 1) % b.players.length;
    b.phase = 'idle';
    b.target = null;
    b.task = '';
    b.dare = '';
    b.kind = null;
    b.reaction = null;
    b.manual = false;
    b.editing = false;
    rt.hooks.renderGameArea();
    const p = b.players[b.turn];
    if (!p.isUser) setTimeout(guarded(bottleSpin), 1100);
}

export function renderBottleArea(canvas) {
    const b = rt.gameState.bottle;
    if (!b) return;
    const wrap = $('<div class="rpg-bt-wrap"></div>');
    wrap.append(`<div class="rpg-bt-modes">${escapeHtml(t('bt_mode'))} ` + ['kiss', 'wish', 'mix'].map(m =>
        `<button class="rpg-bt-mode ${b.mode === m ? 'sel' : ''}" data-m="${m}">${escapeHtml(t('bt_mode_' + m))}</button>`).join('') + '</div>');

    const n = b.players.length, R = 108, C = 140;
    const circle = $('<div class="rpg-bt-circle"></div>');
    b.players.forEach((p, i) => {
        const a = (-90 + i * 360 / n) * Math.PI / 180;
        const x = C + R * Math.cos(a), y = C + R * Math.sin(a);
        const cls = (i === b.turn ? 'spinner' : '') + (b.phase !== 'spinning' && i === b.target ? ' target' : '');
        circle.append(`<div class="rpg-bt-player ${cls}" style="left:${Math.round(x)}px;top:${Math.round(y)}px;">${p.token}<span>${escapeHtml(p.name)}</span></div>`);
    });
    circle.append(`<div class="rpg-bt-bottle" style="transform:rotate(${b.angle}deg)">➤</div>`);
    wrap.append(circle);

    const cur = b.players[b.turn];
    if (b.phase === 'idle') wrap.append(`<div class="rpg-bt-task">${escapeHtml(cur.isUser ? t('bt_your_turn') : t('bt_turn', { name: cur.name }))}</div>`);
    else if (b.phase === 'spinning') wrap.append(`<div class="rpg-bt-task">${escapeHtml(t('bt_spinning', { name: cur.name }))}</div>`);
    else if (b.editing) {
        wrap.append(`<div class="rpg-bt-own">
            <textarea id="rpg-bt-own-text" maxlength="180" placeholder="${escapeHtml(t('bt_own_ph'))}">${escapeHtml(b.dare || '')}</textarea>
            <div class="rpg-bt-own-row">
                <button class="rpg-game-action-btn" id="rpg-bt-own-save">${escapeHtml(t('bt_own_save'))}</button>
                <button class="rpg-game-action-btn alt" id="rpg-bt-own-ai">${escapeHtml(t('bt_ai'))}</button>
                ${b.dare ? `<button class="rpg-game-action-btn alt" id="rpg-bt-own-cancel">${escapeHtml(t('bt_own_cancel'))}</button>` : ''}
            </div></div>`);
    } else if (b.task) {
        wrap.append(`<div class="rpg-bt-task hot">${escapeHtml(b.task)}</div>`);
    }

    const ctrl = $('<div class="rpg-bj-controls"></div>');
    if (b.phase === 'idle' && cur.isUser) {
        ctrl.append(`<button class="rpg-game-action-btn" id="rpg-bt-spin"><i class="fa-solid fa-rotate"></i> ${escapeHtml(t('bt_spin'))}</button>`);
    }
    if (b.phase === 'result' && !b.editing) {
        ctrl.append(`<button class="rpg-game-action-btn" id="rpg-bt-insert"><i class="fa-solid fa-paper-plane"></i> ${escapeHtml(t('bt_insert'))}</button>`);
        if (b.kind === 'wish') {
            ctrl.append(`<button class="rpg-game-action-btn alt" id="rpg-bt-reroll">${escapeHtml(t('bt_reroll'))}</button>`);
            ctrl.append(`<button class="rpg-game-action-btn alt" id="rpg-bt-own">${escapeHtml(t('bt_own'))}</button>`);
        }
        ctrl.append(`<button class="rpg-game-action-btn alt" id="rpg-bt-next">${escapeHtml(t('bt_next'))}</button>`);
    }
    wrap.append(ctrl);
    canvas.append(wrap);

    // Zero-redraw mode toggle (updates .sel in place without resetting the bottle circle)
    wrap.find('.rpg-bt-mode').on('click', function () {
        const m = $(this).data('m');
        b.mode = m;
        wrap.find('.rpg-bt-mode').each(function () {
            $(this).toggleClass('sel', $(this).data('m') === m);
        });
    });
    $('#rpg-bt-spin').on('click', bottleSpin);
    $('#rpg-bt-insert').on('click', bottleInsertScene);
    $('#rpg-bt-next').on('click', bottleNext);
    $('#rpg-bt-reroll').on('click', () => {
        const bb = rt.gameState.bottle;
        if (bb && bb.phase === 'result') {
            bb.task = t('bt_wish_gen');
            bb.reaction = null;
            bb.manual = false;
            rt.hooks.renderGameArea();
            bottleMakeDare();
        }
    });
    $('#rpg-bt-own').on('click', () => {
        const bb = rt.gameState.bottle;
        if (bb && bb.phase === 'result') {
            bb.editing = true;
            rt.hooks.renderGameArea();
            $('#rpg-bt-own-text').trigger('focus');
        }
    });
    $('#rpg-bt-own-cancel').on('click', () => {
        const bb = rt.gameState.bottle;
        if (bb) { bb.editing = false; rt.hooks.renderGameArea(); }
    });
    $('#rpg-bt-own-ai').on('click', () => {
        const bb = rt.gameState.bottle;
        if (!bb || bb.phase !== 'result') return;
        bb.editing = false;
        bb.manual = false;
        bb.reaction = null;
        bb.task = t('bt_wish_gen');
        rt.hooks.renderGameArea();
        bottleMakeDare();
    });
    $('#rpg-bt-own-save').on('click', () => {
        const bb = rt.gameState.bottle;
        if (!bb || bb.phase !== 'result') return;
        const v = String($('#rpg-bt-own-text').val() || '').trim().slice(0, 180);
        if (!v) return;
        const sp = bb.players[bb.turn], tg = bb.players[bb.target];
        bb.dare = v;
        bb.manual = true;
        bb.editing = false;
        bb.reaction = null;
        bb.task = t('bt_task_wish', { spinner: sp.name, target: tg.name, dare: v });
        rt.hooks.addGameChatMessage('system', bb.task);
        rt.hooks.renderGameArea();
        bottleReactions(sp, tg);
    });
}
