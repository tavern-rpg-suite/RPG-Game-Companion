import { getContext, extension_settings } from '../../../extensions.js';
import { saveSettingsDebounced, characters } from '../../../../script.js';
import { MODULE_NAME, DEFAULT_SETTINGS } from './constants.js';
import { translate } from './locales/i18n.js';

export const rt = {
    settings: {},
    gameState: {
        active: false,
        gameType: null,
        opponentName: '',
        chatLog: [],
        turn: 'user',
        winner: null,
        selectedSquare: null,
        tttBoard: Array(9).fill(null),
        bsUserGrid: Array(36).fill(null),
        bsBotGrid: Array(36).fill(null),
        disposition: { mode: 'fair', skill: 3, reason: '' },
        deck: [],
        playerCards: [],
        dealerCards: [],
        blackjackPhase: 'player',
        rpsPlayerScore: 0,
        rpsBotScore: 0,
        rpsLast: null,
        poker: null,
        pig: null,
        whist: null,
        bottle: null,
    },
    chessInstance: null,
    gameSession: 0,
    lastCommentAt: 0,
    recentModes: {},   // opponentName -> last up to 4 resolved modes ('fair'|'throw'|'cheat')
    hooks: {
        renderGameArea: null,
        addGameChatMessage: null,
        removeTypingIndicator: null,
        resolveGame: null,
        generateAiCommentary: null,
        initUI: null,
    },
};

export function setHooks(next) {
    Object.assign(rt.hooks, next);
}

export function t(key, vars) {
    return translate(rt.settings.language, key, vars);
}

export function langName() {
    return rt.settings.language === 'ru' ? 'Russian' : 'English';
}

export function userName() {
    const c = getContext();
    return (c && c.name1) ? c.name1 : 'Player';
}

export function loadSettings() {
    if (!extension_settings[MODULE_NAME]) extension_settings[MODULE_NAME] = {};
    rt.settings = Object.assign({}, DEFAULT_SETTINGS, extension_settings[MODULE_NAME]);
    if (!Number.isFinite(rt.settings.contextMessages)) rt.settings.contextMessages = DEFAULT_SETTINGS.contextMessages;
    if (!Number.isFinite(rt.settings.temperature)) rt.settings.temperature = DEFAULT_SETTINGS.temperature;
}

export function saveSettings() {
    extension_settings[MODULE_NAME] = rt.settings;
    saveSettingsDebounced();
}

export function nextSession() {
    rt.gameSession += 1;
    return rt.gameSession;
}

export function guarded(fn) {
    const sess = rt.gameSession;
    return (...a) => {
        if (sess !== rt.gameSession || !rt.gameState.active) return;
        fn(...a);
    };
}

// Soft-throw helper: even when a character decides to go easy, they still resist playfully
// instead of handing over effortless zero-tension wins on every single move.
export function softThrowRoll(prob = 0.5) {
    return rt.gameState.disposition.mode === 'throw' && Math.random() < prob;
}

export function isChatOpen() {
    const c = getContext();
    if (!c) return false;
    if (c.groupId) return true;
    if (c.characterId !== undefined && c.characterId !== null) return true;
    return false;
}

export function getCurrentOpponent() {
    const context = getContext();
    if (context.chat && context.chat.length > 0) {
        for (let i = context.chat.length - 1; i >= 0; i--) {
            const msg = context.chat[i];
            if (!msg.is_user && !msg.is_system && msg.name) {
                const char = characters.find(c => c.name === msg.name);
                if (char) return char;
            }
        }
    }
    return characters[context.characterId] || { name: t('default_char'), avatar: '' };
}
