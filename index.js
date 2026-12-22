import { eventSource, event_types } from '../../../../script.js';
import './suite-core.js';   // the suite's shared core: one seal for the floating buttons, the request queue, one "when and where"
import { rt, setHooks, loadSettings, nextSession } from './state.js';
import { generateAiCommentary } from './api.js';
import {
    renderGameArea, addGameChatMessage, removeTypingIndicator,
    resolveGame, initUI,
} from './ui.js';
import { renderSettingsUI } from './settings.js';
import { pickClose } from './picks.js';

setHooks({
    renderGameArea,
    addGameChatMessage,
    removeTypingIndicator,
    resolveGame,
    generateAiCommentary,
    initUI,
});

jQuery(() => {
    loadSettings();
    renderSettingsUI();
    initUI();

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && $('#rpg-game-modal').hasClass('visible') && !document.querySelector('.rpggc-pick') && !document.getElementById('rpg-angel')) {
            $('#rpg-game-modal').removeClass('visible');
        }
    });

    eventSource.on(event_types.CHAT_CHANGED, () => {
        pickClose(false);
        initUI();
        nextSession();
        rt.gameState.active = false;
        $('#rpg-game-modal').remove();
    });

    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, () => {
        initUI();
    });
});
