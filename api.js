import { getContext, extension_settings } from '../../../extensions.js';
import { characters } from '../../../../script.js';
import { MODULE_NAME, KEY_SOURCES } from './constants.js';
import { rt, t, langName, userName } from './state.js';
import { dispositionPrompt, commentaryMoodHint, commentaryPrompt } from './prompts.js';

/* ------------------------------------------------------------
   ENDPOINT HANDLING — reaching the server only.
   ------------------------------------------------------------ */
export function normalizeBase(url) {
    let u = String(url || '').trim().replace(/\s+/g, '');
    if (!u) return u;
    u = u.replace(/\/+$/, '');
    u = u.replace(/\/(chat\/completions|completions|images|images\/generations|embeddings)$/i, '');
    if (!/\/v\d+($|\/)/i.test(u)) u += '/v1';
    return u;
}

export function isLocalEndpoint(url) {
    const u = String(url || '').toLowerCase();
    if (!u) return false;
    return /(^|\/\/)(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|host\.docker\.internal)([:/]|$)/.test(u)
        || /:(5001|5000|8080|8000|1234|11434|5002)(\/|$)/.test(u)
        || /192\.168\.|10\.\d+\.|172\.(1[6-9]|2\d|3[01])\./.test(u);
}

export function wantsStrictJson(url) {
    if (rt.settings.strictJson === false) return false;
    return !isLocalEndpoint(url);
}

export function borrowedRaw() {
    for (const src of KEY_SOURCES) {
        if (src === MODULE_NAME) continue;
        try {
            const x = extension_settings[src];
            if (x && x.apiKey && x.model) return { url: x.baseUrl, key: x.apiKey, model: x.model, from: src };
        } catch (e) { /* a neighbour with broken settings must not break us */ }
    }
    return { url: '', key: '', model: '', from: null };
}

export function apiConf() {
    const own = String(rt.settings.baseUrl || '').trim();
    const ownKey = String(rt.settings.apiKey || '').trim();
    const ownModel = String(rt.settings.model || '').trim();
    if (own) {
        const local = isLocalEndpoint(own);
        const b = (ownKey && ownModel) ? { key: '', model: '', from: null } : borrowedRaw();
        return {
            url: own,
            key: ownKey || (local ? 'local' : b.key),
            model: ownModel || (local ? '' : b.model),
            from: ownKey ? null : (local ? null : b.from),
        };
    }
    if (ownKey && ownModel) return { url: '', key: ownKey, model: ownModel, from: null };
    const b = borrowedRaw();
    return b.key ? b : { url: '', key: ownKey, model: ownModel, from: null };
}

export function apiKey() { return apiConf().key || ''; }
export function apiUrl() { return normalizeBase(apiConf().url) || 'https://openrouter.ai/api/v1'; }
export function apiModel() { return apiConf().model || ''; }
export function borrowedFrom() { return apiConf().from; }

// === SHARED API CALL (with transient retries & safe parsing) ===
export async function callApi(messages, { json = false, maxTokens = 120 } = {}) {
    if (!apiKey()) throw new Error('No API key');
    const url = apiUrl() + '/chat/completions';
    const body = { model: apiModel(), messages, temperature: rt.settings.temperature, max_tokens: maxTokens };
    if (json && wantsStrictJson(url)) body.response_format = { type: 'json_object' };

    const maxRetries = 2;
    const wait = i => new Promise(r => setTimeout(r, 1200 * (i + 1)));
    for (let i = 0; i <= maxRetries; i++) {
        let r;
        try {
            r = await fetch(url, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${apiKey().trim()}`, 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
        } catch (netErr) {
            if (i < maxRetries) { await wait(i); continue; }
            throw netErr;
        }
        if ([429, 500, 502, 503, 504].includes(r.status)) {
            if (i < maxRetries) { await wait(i); continue; }
            throw new Error('API ' + r.status);
        }
        if (!r.ok) throw new Error('API ' + r.status);
        const data = await r.json();
        if (data && data.error) throw new Error(data.error.message || 'API error');
        return String(data?.choices?.[0]?.message?.content ?? '').trim();
    }
}

// Anti-throw post-check: prevents characters from constantly throwing games even with high affection.
// Never allows 'throw' twice in a row against the same opponent, and otherwise caps it to ~35%.
export function applyDispositionGuard(opponentName, rawMode, rawSkill, rawReason, rng = Math.random) {
    const key = String(opponentName || '');
    const hist = Array.isArray(rt.recentModes[key]) ? rt.recentModes[key] : [];
    const lastMode = hist.length ? hist[hist.length - 1] : null;
    let mode = ['fair', 'throw', 'cheat'].includes(rawMode) ? rawMode : 'fair';

    if (mode === 'throw') {
        if (lastMode === 'throw' || rng() >= 0.35) {
            mode = 'fair';
        }
    }

    const skill = Math.max(1, Math.min(5, parseInt(rawSkill, 10) || 3));
    const reason = String(rawReason || '');

    const nextHist = hist.concat(mode).slice(-4);
    if (key) rt.recentModes[key] = nextHist;
    return { mode, skill, reason };
}

// === HIDDEN DIFFICULTY (personality + context) ===
export async function determineDisposition() {
    const mySess = rt.gameSession;
    rt.gameState.disposition = { mode: 'fair', skill: 3, reason: '' };
    if (!apiKey()) return;
    try {
        const context = getContext();
        const char = characters.find(c => c.name === rt.gameState.opponentName) || characters[context.characterId];
        const persona = char ? `${char.description || ''}\n${char.personality || ''}` : '';
        const num = Math.min(rt.settings.contextMessages || 10, context.chat.length);
        const recent = context.chat.slice(-num).filter(m => !m.is_system).map(m => `${m.name}: ${m.mes}`).join('\n\n');

        const sys = dispositionPrompt(rt.gameState.opponentName, persona, recent);
        const raw = await callApi([{ role: 'system', content: sys }], { json: true, maxTokens: 120 });
        if (mySess !== rt.gameSession || !rt.gameState.active) return;
        const m = raw.match(/\{[\s\S]*\}/);
        const res = JSON.parse(m ? m[0] : raw);
        if (res && ['fair', 'throw', 'cheat'].includes(res.mode)) {
            rt.gameState.disposition = applyDispositionGuard(
                rt.gameState.opponentName,
                res.mode,
                res.skill,
                res.reason,
            );
        }
        console.log('[RPG Game] disposition:', rt.gameState.disposition);
    } catch (e) {
        console.error('[RPG Game] disposition error:', e);
    }
}

// === AI COMMENTATOR ===
export async function generateAiCommentary(gameEvent, force = false, speaker = null) {
    if (!apiKey()) return;
    const now = Date.now();
    if (!force) {
        if (now - rt.lastCommentAt < 6000) return;   // no more than once per ~6s
        if (Math.random() < 0.5) return;              // and sometimes just stays silent
    }
    rt.lastCommentAt = now;
    const sess = rt.gameSession;
    const context = getContext();
    const charName = speaker || rt.gameState.opponentName;
    const num = Math.min(rt.settings.contextMessages || 10, context.chat.length);
    const mainHistory = context.chat.slice(-num).filter(m => !m.is_system).map(m => `${m.name}: ${m.mes}`).join('\n\n');
    const gameHistoryText = rt.gameState.chatLog.slice(-5).map(m => `${m.sender === 'user' ? userName() : (m.who || charName)}: ${m.text}`).join('\n');

    const moodHint = commentaryMoodHint(rt.gameState.disposition.mode, !!(speaker && speaker !== rt.gameState.opponentName));
    const systemPrompt = commentaryPrompt(
        charName,
        userName(),
        mainHistory,
        gameHistoryText,
        moodHint,
        rt.gameState.disposition.reason,
        gameEvent,
        langName(),
    );

    rt.hooks.addGameChatMessage('typing', t('thinking', { name: charName }));
    try {
        const comment = await callApi([{ role: 'system', content: systemPrompt }], { maxTokens: 100 });
        rt.hooks.removeTypingIndicator();
        if (sess !== rt.gameSession) return null;
        if (comment) rt.hooks.addGameChatMessage('bot', comment, charName);
        return comment || null;
    } catch (e) {
        rt.hooks.removeTypingIndicator();
        console.error('Commentary error:', e);
    }
}
