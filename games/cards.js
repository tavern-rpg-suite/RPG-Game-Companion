import { rt, t, userName, guarded, softThrowRoll } from '../state.js';

export function buildDeck() {
    const suits = [['♠', false], ['♣', false], ['♥', true], ['♦', true]];
    const ranks = [['A', 11], ['2', 2], ['3', 3], ['4', 4], ['5', 5], ['6', 6], ['7', 7], ['8', 8], ['9', 9], ['10', 10], ['J', 10], ['Q', 10], ['K', 10]];
    const d = [];
    for (const [s, red] of suits) for (const [r, v] of ranks) d.push({ rank: r, suit: s, val: v, red });
    for (let i = d.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [d[i], d[j]] = [d[j], d[i]];
    }
    return d;
}

export function rankValue(r) {
    return ({ 'A': 14, 'K': 13, 'Q': 12, 'J': 11, '10': 10, '9': 9, '8': 8, '7': 7, '6': 6, '5': 5, '4': 4, '3': 3, '2': 2 })[r];
}

/* ============================================================
   21 / BLACKJACK
   ============================================================ */
function bjDraw() {
    if (!rt.gameState.deck.length) rt.gameState.deck = buildDeck();
    return rt.gameState.deck.pop();
}

export function handValue(cards) {
    let v = cards.reduce((a, c) => a + c.val, 0);
    let aces = cards.filter(c => c.rank === 'A').length;
    while (v > 21 && aces > 0) { v -= 10; aces--; }
    return v;
}

export function initBlackjack() {
    rt.gameState.deck = buildDeck();
    rt.gameState.playerCards = [bjDraw(), bjDraw()];
    rt.gameState.dealerCards = [bjDraw(), bjDraw()];
    rt.gameState.blackjackPhase = 'player';
    rt.gameState.winner = null;
    rt.hooks.addGameChatMessage('system', t('bj_start', { name: rt.gameState.opponentName }));
    rt.hooks.renderGameArea();
    if (handValue(rt.gameState.playerCards) === 21) {
        rt.gameState.blackjackPhase = 'dealer';
        setTimeout(guarded(dealerPlay), 700);
    }
}

export function bjHit() {
    if (rt.gameState.blackjackPhase !== 'player' || rt.gameState.winner) return;
    rt.gameState.playerCards.push(bjDraw());
    rt.hooks.renderGameArea();
    if (handValue(rt.gameState.playerCards) > 21) {
        rt.gameState.blackjackPhase = 'done';
        rt.gameState.winner = 'bot';
        rt.hooks.renderGameArea();
        rt.hooks.addGameChatMessage('system', t('bj_bust'));
        rt.hooks.resolveGame();
        rt.hooks.generateAiCommentary(`${userName()} busted (over 21) in 21. You win.`, true);
    }
}

export function bjStand() {
    if (rt.gameState.blackjackPhase !== 'player' || rt.gameState.winner) return;
    rt.gameState.blackjackPhase = 'dealer';
    rt.hooks.addGameChatMessage('system', t('bj_reveal', { name: rt.gameState.opponentName }));
    rt.hooks.renderGameArea();
    setTimeout(guarded(dealerPlay), 700);
}

function dealerPlay() {
    const d = rt.gameState.disposition.mode;
    const pv = handValue(rt.gameState.playerCards);
    let safety = 0;

    if (softThrowRoll(0.55)) {
        while (handValue(rt.gameState.dealerCards) > pv && handValue(rt.gameState.dealerCards) <= 21 && rt.gameState.deck.length && safety < 12) {
            rt.gameState.dealerCards.push(bjDraw());
            safety++;
        }
    } else if (d === 'cheat') {
        while (handValue(rt.gameState.dealerCards) <= pv && handValue(rt.gameState.dealerCards) < 21 && rt.gameState.deck.length && safety < 14) {
            let idx = rt.gameState.deck.findIndex(c => {
                const v = handValue(rt.gameState.dealerCards.concat(c));
                return v <= 21 && v > pv;
            });
            if (idx < 0) idx = rt.gameState.deck.findIndex(c => handValue(rt.gameState.dealerCards.concat(c)) <= 21);
            if (idx < 0) break;
            rt.gameState.dealerCards.push(rt.gameState.deck.splice(idx, 1)[0]);
            safety++;
        }
    } else {
        while (handValue(rt.gameState.dealerCards) < 17 && rt.gameState.deck.length && safety < 12) {
            rt.gameState.dealerCards.push(bjDraw());
            safety++;
        }
    }
    resolveBlackjack();
}

function resolveBlackjack() {
    rt.gameState.blackjackPhase = 'done';
    const pv = handValue(rt.gameState.playerCards), dv = handValue(rt.gameState.dealerCards);
    if (pv > 21) rt.gameState.winner = 'bot';
    else if (dv > 21) rt.gameState.winner = 'user';
    else if (pv > dv) rt.gameState.winner = 'user';
    else if (dv > pv) rt.gameState.winner = 'bot';
    else rt.gameState.winner = 'draw';
    rt.hooks.renderGameArea();
    rt.hooks.resolveGame();
    const who = rt.gameState.winner === 'user' ? userName() : (rt.gameState.winner === 'bot' ? 'you' : 'a tie');
    rt.hooks.generateAiCommentary(`21 result — ${userName()}: ${pv}, you: ${dv}. Winner: ${who}.`, true);
}

/* ============================================================
   POKER (5-card draw, heads-up)
   ============================================================ */
function evalHand(cards) {
    const vals = cards.map(c => rankValue(c.rank)).sort((a, b) => b - a);
    const suits = cards.map(c => c.suit);
    const isFlush = suits.every(s => s === suits[0]);
    const uniq = [...new Set(vals)].sort((a, b) => b - a);
    let isStraight = false, straightHigh = 0;
    if (uniq.length === 5) {
        if (uniq[0] - uniq[4] === 4) { isStraight = true; straightHigh = uniq[0]; }
        else if (uniq[0] === 14 && uniq[1] === 5 && uniq[2] === 4 && uniq[3] === 3 && uniq[4] === 2) { isStraight = true; straightHigh = 5; }
    }
    const counts = {};
    vals.forEach(v => { counts[v] = (counts[v] || 0) + 1; });
    const groups = Object.entries(counts).map(([v, c]) => [c, parseInt(v, 10)]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    const countsArr = groups.map(g => g[0]);
    const orderedVals = groups.map(g => g[1]);
    let cat;
    if (isStraight && isFlush) cat = (straightHigh === 14) ? 9 : 8;
    else if (countsArr[0] === 4) cat = 7;
    else if (countsArr[0] === 3 && countsArr[1] === 2) cat = 6;
    else if (isFlush) cat = 5;
    else if (isStraight) cat = 4;
    else if (countsArr[0] === 3) cat = 3;
    else if (countsArr[0] === 2 && countsArr[1] === 2) cat = 2;
    else if (countsArr[0] === 2) cat = 1;
    else cat = 0;
    let tb;
    if (cat === 4 || cat === 8) tb = [straightHigh];
    else if (cat === 5 || cat === 0) tb = vals;
    else tb = orderedVals;
    return [cat, ...tb];
}

function cmpHand(a, b) {
    const x = evalHand(a), y = evalHand(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
        const xa = x[i] || 0, yb = y[i] || 0;
        if (xa !== yb) return xa - yb;
    }
    return 0;
}

export function handName(cards) {
    return t('hand_' + evalHand(cards)[0]);
}

export function initPoker() {
    rt.gameState.poker = { playerChips: 100, botChips: 100 };
    rt.gameState.winner = null;
    pokerDealHand();
    rt.hooks.addGameChatMessage('system', t('poker_start', { name: rt.gameState.opponentName }));
}

export function pokerDealHand() {
    const p = rt.gameState.poker;
    p.deck = buildDeck();
    p.playerHand = [p.deck.pop(), p.deck.pop(), p.deck.pop(), p.deck.pop(), p.deck.pop()];
    p.botHand = [p.deck.pop(), p.deck.pop(), p.deck.pop(), p.deck.pop(), p.deck.pop()];
    p.selected = [];
    p.revealed = false;
    p.handResult = '';
    const ante = Math.min(5, p.playerChips, p.botChips);
    p.playerChips -= ante;
    p.botChips -= ante;
    p.pot = ante * 2;
    p.callAmount = 0;
    p.phase = 'draw';
    rt.hooks.renderGameArea();
}

// Zero-redraw card selection toggle (prevents replaying the deal animation on every card click)
export function pokerToggleDiscard(i, cardEl = null) {
    const p = rt.gameState.poker;
    if (!p || p.phase !== 'draw') return;
    const s = p.selected;
    const idx = s.indexOf(i);
    const active = idx < 0;
    if (active) s.push(i);
    else s.splice(idx, 1);

    const el = cardEl || document.querySelector(`#rpg-game-canvas .rpg-poker-player-cards .rpg-card[data-pi="${i}"]`);
    if (el) el.classList.toggle('discard', active);
    const drawBtn = document.getElementById('rpg-poker-draw');
    if (drawBtn) {
        drawBtn.innerHTML = `<i class="fa-solid fa-right-left"></i> ${t('exchange')} (${s.length})`;
    }
}

function pokerKeepMask(hand) {
    const counts = {};
    hand.forEach(c => { counts[c.rank] = (counts[c.rank] || 0) + 1; });
    const suitCounts = {};
    hand.forEach(c => { suitCounts[c.suit] = (suitCounts[c.suit] || 0) + 1; });
    let flushSuit = null;
    for (const s in suitCounts) if (suitCounts[s] >= 4) flushSuit = s;
    const keep = hand.map(c => flushSuit ? c.suit === flushSuit : counts[c.rank] >= 2);
    if (keep.every(k => !k)) {
        let hi = 0, hv = -1;
        hand.forEach((c, i) => { const v = rankValue(c.rank); if (v > hv) { hv = v; hi = i; } });
        keep[hi] = true;
    }
    return keep;
}

function pokerCheatImprove() {
    const p = rt.gameState.poker;
    let safety = 0;
    while (cmpHand(p.botHand, p.playerHand) <= 0 && p.deck.length && safety < 25) {
        let wi = 0, wv = 99;
        p.botHand.forEach((c, i) => { const v = rankValue(c.rank); if (v < wv) { wv = v; wi = i; } });
        let bestIdx = -1, bestCmp = cmpHand(p.botHand, p.playerHand);
        for (let k = 0; k < p.deck.length; k++) {
            const saved = p.botHand[wi];
            p.botHand[wi] = p.deck[k];
            const c = cmpHand(p.botHand, p.playerHand);
            p.botHand[wi] = saved;
            if (c > bestCmp) { bestCmp = c; bestIdx = k; }
        }
        if (bestIdx < 0) break;
        p.botHand[wi] = p.deck.splice(bestIdx, 1)[0];
        safety++;
    }
}

function pokerThrowWeaken() {
    const p = rt.gameState.poker;
    let safety = 0;
    while (cmpHand(p.botHand, p.playerHand) >= 0 && p.deck.length && safety < 25) {
        let hi = 0, hv = -1;
        p.botHand.forEach((c, i) => { const v = rankValue(c.rank); if (v > hv) { hv = v; hi = i; } });
        let li = 0, lv = 99;
        p.deck.forEach((c, k) => { const v = rankValue(c.rank); if (v < lv) { lv = v; li = k; } });
        p.botHand[hi] = p.deck.splice(li, 1)[0];
        safety++;
    }
}

function pokerAiDraw() {
    const p = rt.gameState.poker;
    const d = rt.gameState.disposition.mode;
    const doThrow = softThrowRoll(0.5);
    let keep;
    if (doThrow) {
        keep = p.botHand.map(() => false);
        let lo = 0, lv = 99;
        p.botHand.forEach((c, i) => { const v = rankValue(c.rank); if (v < lv) { lv = v; lo = i; } });
        keep[lo] = true;
    } else {
        keep = pokerKeepMask(p.botHand);
    }
    for (let i = 0; i < 5; i++) {
        if (!keep[i] && p.deck.length) p.botHand[i] = p.deck.pop();
    }
    if (d === 'cheat') pokerCheatImprove();
    if (doThrow) pokerThrowWeaken();
}

export function pokerConfirmDraw() {
    const p = rt.gameState.poker;
    if (p.phase !== 'draw') return;
    p.selected.forEach(i => { if (p.deck.length) p.playerHand[i] = p.deck.pop(); });
    p.selected = [];
    pokerAiDraw();
    p.phase = 'p_bet';
    rt.hooks.addGameChatMessage('system', t('poker_swapped', { name: rt.gameState.opponentName }));
    rt.hooks.renderGameArea();
}

export function pokerBet(action) {
    const p = rt.gameState.poker;
    if (p.phase !== 'p_bet') return;
    if (action === 'bet') {
        const amt = Math.min(10, p.playerChips);
        p.playerChips -= amt;
        p.pot += amt;
        rt.hooks.addGameChatMessage('system', t('poker_you_bet', { amt }));
        p.phase = 'wait';
        rt.hooks.renderGameArea();
        setTimeout(guarded(() => pokerAiVsBet(amt)), 650);
    } else {
        rt.hooks.addGameChatMessage('system', t('poker_you_check'));
        p.phase = 'wait';
        rt.hooks.renderGameArea();
        setTimeout(guarded(pokerAiVsCheck), 650);
    }
}

function pokerAiVsCheck() {
    const p = rt.gameState.poker;
    const d = rt.gameState.disposition.mode;
    const cat = evalHand(p.botHand)[0];
    const ahead = cmpHand(p.botHand, p.playerHand) > 0;
    let bet;
    if (d === 'cheat') bet = ahead;
    else if (softThrowRoll(0.5)) bet = false;
    else bet = cat >= 2 || (cat >= 1 && Math.random() < rt.gameState.disposition.skill / 6);
    if (bet && p.botChips > 0) {
        const amt = Math.min(10, p.botChips);
        p.botChips -= amt;
        p.pot += amt;
        p.callAmount = amt;
        p.phase = 'p_respond';
        rt.hooks.addGameChatMessage('system', t('poker_opp_bets', { name: rt.gameState.opponentName, amt }));
        rt.hooks.renderGameArea();
        return;
    }
    rt.hooks.addGameChatMessage('system', t('poker_opp_checks', { name: rt.gameState.opponentName }));
    pokerShowdown();
}

function pokerAiVsBet(amount) {
    const p = rt.gameState.poker;
    const d = rt.gameState.disposition.mode;
    const cat = evalHand(p.botHand)[0];
    const ahead = cmpHand(p.botHand, p.playerHand) > 0;
    let action;
    if (d === 'cheat') action = ahead ? 'raise' : 'fold';
    else if (softThrowRoll(0.45)) action = 'fold';
    else {
        if (cat >= 4) action = 'raise';
        else if (cat >= 1) action = 'call';
        else action = (Math.random() < rt.gameState.disposition.skill / 8) ? 'call' : 'fold';
    }
    if (action === 'fold') {
        rt.hooks.addGameChatMessage('system', t('poker_opp_folds', { name: rt.gameState.opponentName }));
        pokerAward('user', false);
        return;
    }
    if (action === 'call' || p.botChips <= amount) {
        const amt = Math.min(amount, p.botChips);
        p.botChips -= amt;
        p.pot += amt;
        rt.hooks.addGameChatMessage('system', t('poker_opp_calls', { name: rt.gameState.opponentName }));
        pokerShowdown();
        return;
    }
    const callPart = Math.min(amount, p.botChips);
    p.botChips -= callPart;
    p.pot += callPart;
    const raisePart = Math.min(10, p.botChips);
    p.botChips -= raisePart;
    p.pot += raisePart;
    p.callAmount = raisePart;
    p.phase = 'p_respond';
    rt.hooks.addGameChatMessage('system', t('poker_opp_raises', { name: rt.gameState.opponentName, amt: raisePart }));
    rt.hooks.renderGameArea();
}

export function pokerRespond(action) {
    const p = rt.gameState.poker;
    if (p.phase !== 'p_respond') return;
    if (action === 'fold') {
        rt.hooks.addGameChatMessage('system', t('poker_you_fold'));
        pokerAward('bot', false);
        return;
    }
    const amt = Math.min(p.callAmount, p.playerChips);
    p.playerChips -= amt;
    p.pot += amt;
    rt.hooks.addGameChatMessage('system', t('poker_you_call'));
    pokerShowdown();
}

function pokerShowdown() {
    const p = rt.gameState.poker;
    const c = cmpHand(p.playerHand, p.botHand);
    pokerAward(c > 0 ? 'user' : (c < 0 ? 'bot' : 'draw'), true);
}

function pokerAward(who, isShowdown) {
    const p = rt.gameState.poker;
    p.revealed = !!isShowdown;
    if (who === 'user') {
        p.playerChips += p.pot;
        p.handResult = t('poker_you_pot', { pot: p.pot }) + (isShowdown ? ` — ${handName(p.playerHand)}` : '') + '.';
    } else if (who === 'bot') {
        p.botChips += p.pot;
        p.handResult = t('poker_opp_pot', { name: rt.gameState.opponentName, pot: p.pot }) + (isShowdown ? ` — ${handName(p.botHand)}` : '') + '.';
    } else {
        const half = Math.floor(p.pot / 2);
        p.playerChips += half;
        p.botChips += p.pot - half;
        p.handResult = t('poker_tie', { hand: handName(p.playerHand) });
    }
    p.pot = 0;
    p.phase = 'result';
    rt.hooks.renderGameArea();
    rt.hooks.addGameChatMessage('system', p.handResult);
    rt.hooks.generateAiCommentary(`Poker hand finished. ${p.handResult} Chips now — ${userName()}: ${p.playerChips}, you: ${p.botChips}.`, true);
    if (p.playerChips <= 0) { rt.gameState.winner = 'bot'; rt.hooks.resolveGame(); }
    else if (p.botChips <= 0) { rt.gameState.winner = 'user'; rt.hooks.resolveGame(); }
}

export function pokerNextHand() { pokerDealHand(); }

/* ============================================================
   WHIST (heads-up, tricks & trump, 7 cards each)
   ============================================================ */
function sortWhistHand(h) {
    const order = { '♠': 0, '♥': 1, '♣': 2, '♦': 3 };
    h.sort((a, b) => order[a.suit] - order[b.suit] || rankValue(b.rank) - rankValue(a.rank));
}

function whistRemove(hand, card) {
    const i = hand.indexOf(card);
    if (i >= 0) hand.splice(i, 1);
}

function whistStrength(c, led, trump) {
    if (c.suit === trump) return 200 + rankValue(c.rank);
    if (c.suit === led) return 100 + rankValue(c.rank);
    return rankValue(c.rank);
}

function whistTrickWinner(uc, bc, led, trump) {
    return whistStrength(uc, led, trump) > whistStrength(bc, led, trump) ? 'user' : 'bot';
}

export function initWhist() {
    const deck = buildDeck();
    const trump = deck[deck.length - 1].suit;
    rt.gameState.whist = {
        trump,
        playerHand: deck.slice(0, 7),
        botHand: deck.slice(7, 14),
        table: { user: null, bot: null },
        ledSuit: null,
        turn: 'user',
        playerTricks: 0,
        botTricks: 0,
        message: '',
    };
    sortWhistHand(rt.gameState.whist.playerHand);
    rt.gameState.winner = null;
    rt.hooks.addGameChatMessage('system', t('whist_start', { name: rt.gameState.opponentName, trump }));
    rt.hooks.renderGameArea();
}

export function whistPlayerPlay(index) {
    const w = rt.gameState.whist;
    if (rt.gameState.winner || w.turn !== 'user') return;
    const card = w.playerHand[index];
    if (!card) return;
    const isFollower = w.table.bot !== null;
    if (isFollower) {
        if (w.playerHand.some(c => c.suit === w.ledSuit) && card.suit !== w.ledSuit) {
            toastr.info(t('whist_follow_suit', { suit: w.ledSuit }));
            return;
        }
        w.table.user = card;
        whistRemove(w.playerHand, card);
        resolveWhistTrick();
    } else {
        w.ledSuit = card.suit;
        w.table.user = card;
        whistRemove(w.playerHand, card);
        w.turn = 'bot';
        w.message = t('whist_you_led', { card: card.rank + card.suit });
        rt.hooks.renderGameArea();
        setTimeout(guarded(botWhistFollow), 750);
    }
}

function whistLegalBot(led) {
    const w = rt.gameState.whist;
    return w.botHand.some(c => c.suit === led) ? w.botHand.filter(c => c.suit === led) : [...w.botHand];
}

function botWhistFollow() {
    const w = rt.gameState.whist;
    const led = w.ledSuit, trump = w.trump;
    const legal = whistLegalBot(led);
    const pStr = whistStrength(w.table.user, led, trump);
    const winners = legal.filter(c => whistStrength(c, led, trump) > pStr).sort((a, b) => whistStrength(a, led, trump) - whistStrength(b, led, trump));
    const losers = legal.filter(c => whistStrength(c, led, trump) <= pStr).sort((a, b) => rankValue(a.rank) - rankValue(b.rank));
    const card = softThrowRoll(0.55)
        ? (losers.length ? losers[losers.length - 1] : winners[0])
        : (winners.length ? winners[0] : (losers.length ? losers[0] : legal[0]));
    w.table.bot = card;
    whistRemove(w.botHand, card);
    resolveWhistTrick();
}

function botWhistLead() {
    const w = rt.gameState.whist;
    const trump = w.trump, d = rt.gameState.disposition.mode;
    const byHigh = [...w.botHand].sort((a, b) => rankValue(b.rank) - rankValue(a.rank));
    const byLow = [...w.botHand].sort((a, b) => rankValue(a.rank) - rankValue(b.rank));
    let card;
    if (softThrowRoll(0.55)) card = byLow[0];
    else if (d === 'cheat') {
        const tr = byHigh.filter(c => c.suit === trump);
        card = tr.length ? tr[0] : byHigh[0];
    } else {
        const nt = byHigh.filter(c => c.suit !== trump);
        card = nt.length ? nt[0] : byHigh[0];
    }
    w.ledSuit = card.suit;
    w.table.bot = card;
    whistRemove(w.botHand, card);
    w.turn = 'user';
    w.message = t('whist_opp_led', { name: rt.gameState.opponentName, card: card.rank + card.suit });
    rt.hooks.renderGameArea();
}

function resolveWhistTrick() {
    const w = rt.gameState.whist;
    rt.hooks.renderGameArea();
    const winner = whistTrickWinner(w.table.user, w.table.bot, w.ledSuit, w.trump);
    if (winner === 'user') w.playerTricks++;
    else w.botTricks++;
    w.message = winner === 'user' ? t('whist_trick_you') : t('whist_trick_opp', { name: rt.gameState.opponentName });
    rt.hooks.renderGameArea();
    rt.hooks.generateAiCommentary(`Whist trick won by ${winner === 'user' ? userName() : 'you'}. Tricks ${userName()} ${w.playerTricks} : ${w.botTricks} you.`);
    setTimeout(guarded(() => {
        w.table.user = null;
        w.table.bot = null;
        w.ledSuit = null;
        if (w.playerHand.length === 0 && w.botHand.length === 0) { finishWhist(); return; }
        if (winner === 'bot') {
            w.turn = 'bot';
            rt.hooks.renderGameArea();
            setTimeout(guarded(botWhistLead), 650);
        } else {
            w.turn = 'user';
            w.message = t('your_turn');
            rt.hooks.renderGameArea();
        }
    }), 1000);
}

function finishWhist() {
    const w = rt.gameState.whist;
    rt.gameState.winner = w.playerTricks > w.botTricks ? 'user' : (w.botTricks > w.playerTricks ? 'bot' : 'draw');
    w.turn = 'over';
    w.message = t('whist_over', { a: w.playerTricks, b: w.botTricks });
    rt.hooks.renderGameArea();
    rt.hooks.resolveGame();
    rt.hooks.generateAiCommentary(`Whist game over. Tricks ${userName()} ${w.playerTricks}, you ${w.botTricks}. Winner: ${rt.gameState.winner === 'user' ? userName() : (rt.gameState.winner === 'bot' ? 'you' : 'a tie')}.`, true);
}
