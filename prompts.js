// Prompts sent to the model — kept 100% verbatim from original index.js.

export function dispositionPrompt(opponentName, persona, recent) {
    return `You secretly decide HOW the character "${opponentName}" plays a casual game against the user. This is a hidden difficulty/attitude.
Character personality:
${persona.substring(0, 1200)}

Recent scene:
${recent.substring(0, 1500)}

Pick a mode (DEFAULT is "fair" — most characters simply play to win normally):
- "fair": plays normally and tries to win. CHOOSE THIS unless there is a strong, specific in-character reason not to.
- "cheat": bends the rules to win (clear tricksters, schemers, demons/supernatural, arrogant or ruthlessly competitive types). A clever or proud character is FAR more likely to cheat than to throw.
- "throw": deliberately loses. RARE. Only when the character clearly WANTS the user to win right now (deeply smitten and indulgent, drunk/badly hurt/exhausted, or openly not caring about winning). NEVER throw for a proud, competitive, intelligent, or antagonistic character.
Also pick "skill": integer 1-5 (1 = clumsy/weak, 5 = sharp/strategic). Smart/strategic characters = 4-5.
Important: "throw" must be UNCOMMON. If unsure, pick "fair". A mastermind, schemer or genius is "cheat" or a high-skill "fair" — essentially never "throw".
"reason": one short English sentence, in character.
Output ONLY JSON: {"mode":"fair","skill":3,"reason":"..."}`;
}

export function commentaryMoodHint(mode, isOtherSpeaker) {
    if (isOtherSpeaker) return 'Play it straight and natural.';
    if (mode === 'cheat') return 'Secretly you are bending the rules to win — act sly/confident, but NEVER openly admit cheating.';
    if (mode === 'throw') return 'Secretly you are letting them win — be warm/playful/encouraging, but NEVER admit you are throwing the game.';
    return 'Play it straight and natural.';
}

export function commentaryPrompt(charName, playerName, mainHistory, gameHistoryText, moodHint, reason, gameEvent, lang) {
    return `You are the character "${charName}" playing a mini-game with ${playerName}.
Story context:
${mainHistory}

Game chat so far:
${gameHistoryText}

Hidden attitude: ${moodHint} (${reason})

Task: react to this game event, in character, spoken aloud.
Event: ${gameEvent}

Rules:
1. Speak as "${charName}", in ${lang}, stay in character.
2. Very short (1-2 sentences).
3. Output ONLY the spoken line — no code, no coordinates, no stage directions.`;
}

export function bottleDarePrompt(spinnerName, targetName, recent, lang) {
    return `A party game of spin-the-bottle is being played among story characters. ${spinnerName} spun the bottle and it points at ${targetName}.
Invent ONE short playful dare that ${spinnerName} asks of ${targetName} — flirty, sweet or funny, fitting both characters and the scene below, and something that can be ACTED OUT in roleplay (a kiss on the cheek, a compliment, a slow dance, a confession, singing a verse…). Keep it light and in the spirit of a party game. One sentence, in ${lang}.
Scene:\n${recent}
Output ONLY JSON: {"dare":""}`;
}
