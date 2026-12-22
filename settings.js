import { escapeHtml } from './constants.js';
import { rt, t, saveSettings } from './state.js';
import { initUI } from './ui.js';
import { installGcPicks, enhanceNumberInputs, pickClose } from './picks.js';

export function frameSettings(root) {
    if (!root) return;
    root.querySelectorAll('.inline-drawer-content').forEach(content => {
        if (content.dataset.framed) return;
        content.dataset.framed = '1';
        let box = null;
        [...content.children].forEach(el => {
            if (el.tagName === 'H4') {
                box = document.createElement('div');
                box.className = 'tsx-frame';
                content.insertBefore(box, el);
                el.classList.add('tsx-framehead');
                box.appendChild(el);
                return;
            }
            if (el.tagName === 'HR' && el.classList.contains('sysHR')) { el.remove(); return; }
            if (el.classList.contains('inline-drawer')) { el.classList.add('tsx-subframe'); box = null; return; }
            if (!box && content.querySelector(':scope > .tsx-frame, :scope > .tsx-subframe')) {
                box = document.createElement('div');
                box.className = 'tsx-frame tsx-loose';
                content.insertBefore(box, el);
            }
            if (box) box.appendChild(el);
        });
    });
}

export function renderSettingsUI() {
    const html = `
<div class="extension_settings rpg-game-settings">
    <div class="inline-drawer">
        <div class="rpg-game-toggle inline-drawer-header" style="cursor: pointer;">
            <b><i class="fa-solid fa-gamepad"></i> ${escapeHtml(t('set_title'))}</b>
            <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content" style="display: none; padding-top: 10px;">
            <label class="checkbox_label"><input type="checkbox" id="rpg-game-enabled"> ${escapeHtml(t('set_enable'))}</label>
            <div class="flex-container alignitemscenter flexgap5 margin-b-10 rpggc-row" style="margin-top:8px;">
                <label for="rpg-game-lang">${escapeHtml(t('set_lang'))}</label>
                <select id="rpg-game-lang" class="text_pole">
                    <option value="en">English</option>
                    <option value="ru">Русский</option>
                </select>
            </div>
            <hr class="sysHR">
            <h4>🔌 ${escapeHtml(t('set_api'))}</h4>
            <input type="text" id="rpg-game-base" class="text_pole margin-b-10" placeholder="${escapeHtml(t('set_url'))}" style="width:100%;">
            <input type="password" id="rpg-game-key" class="text_pole margin-b-10" placeholder="${escapeHtml(t('set_key'))}" style="width:100%;">
            <input type="text" id="rpg-game-model" class="text_pole margin-b-10" placeholder="${escapeHtml(t('set_model'))}" style="width:100%;">
            <div class="flex-container alignitemscenter flexgap5 margin-b-10 rpggc-row">
                <label for="rpg-game-ctx">${escapeHtml(t('set_ctx'))}</label>
                <input type="number" id="rpg-game-ctx" class="text_pole" min="2" max="30">
            </div>
            <small style="opacity:0.7;">${escapeHtml(t('set_hint'))}</small>
        </div>
    </div>
</div>`;
    $('#extensions_settings').append(html);
    const root = document.querySelector('.rpg-game-settings');
    frameSettings(root);
    installGcPicks();
    enhanceNumberInputs(root);

    $('.rpg-game-settings .rpg-game-toggle').on('click', function () {
        pickClose(false);
        $(this).next('.inline-drawer-content').slideToggle();
        $(this).find('.inline-drawer-icon').toggleClass('down up');
    });
    $('#rpg-game-enabled').prop('checked', rt.settings.enabled).on('change', function () {
        rt.settings.enabled = this.checked;
        saveSettings();
        initUI();
    });
    $('#rpg-game-lang').val(rt.settings.language || 'en').on('change', function () {
        pickClose(false);
        rt.settings.language = $(this).val();
        saveSettings();
        $('.rpg-game-settings').remove();
        renderSettingsUI();
        $('.rpg-game-settings .inline-drawer-content').show();
        $('.rpg-game-settings .inline-drawer-icon').removeClass('down').addClass('up');
        $('#rpg-game-modal').remove();
        initUI();
    });
    $('#rpg-game-base').val(rt.settings.baseUrl).on('change', function () { rt.settings.baseUrl = $(this).val(); saveSettings(); });
    $('#rpg-game-key').val(rt.settings.apiKey).on('change', function () { rt.settings.apiKey = $(this).val(); saveSettings(); });
    $('#rpg-game-model').val(rt.settings.model).on('change', function () { rt.settings.model = $(this).val(); saveSettings(); });
    $('#rpg-game-ctx').val(rt.settings.contextMessages).on('change', function () {
        rt.settings.contextMessages = Math.min(30, Math.max(2, parseInt($(this).val(), 10) || 10));
        $(this).val(rt.settings.contextMessages);
        saveSettings();
    });
}
