// Search text matching that works across languages and scripts.

// Marks people usually leave out when typing: Latin/Greek/Cyrillic accents, Hebrew and
// Arabic vowel points, the Devanagari nukta, and invisible joiners/direction marks.
// Other marks (such as Hindi vowel signs) change the word, so they stay.
const OPTIONAL_MARKS = /[̀-֑ͯ-ֽֿ-ׇً-़ٰٟ­​-‏⁠﻿]/g;

function foldText(text) {
    return text
        .normalize('NFKD')
        .replace(OPTIONAL_MARKS, '')
        .normalize('NFKC') // Rejoins Korean and Japanese characters, unifies full/half width
        .toUpperCase().toLowerCase() // Upper first, so that ß matches ss
        .replace(OPTIONAL_MARKS, '')
        .replace(/ς/g, 'σ')
        .replace(/[‘’ʼ]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/[ァ-ヶ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60)); // Katakana to hiragana
}

const splitTerms = (query) => foldText(query).split(/\s+/).filter(Boolean);

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

// Split text into [{ text, isMatch }], marking whole characters that contain a term.
function splitByMatches(text, terms) {
    const characters = [...graphemes.segment(text)].map(({ segment }) => segment);
    let folded = '';
    const owner = []; // Position in the folded text -> index of the original character
    characters.forEach((character, index) => {
        const part = foldText(character);
        folded += part;
        for (let i = 0; i < part.length; i++) owner.push(index);
    });

    const matched = new Set();
    terms.forEach((term) => {
        for (let at = folded.indexOf(term); at !== -1; at = folded.indexOf(term, at + term.length)) {
            for (let i = owner[at]; i <= owner[at + term.length - 1]; i++) matched.add(i);
        }
    });

    const parts = [];
    characters.forEach((character, index) => {
        const isMatch = matched.has(index);
        const last = parts.at(-1);
        if (last?.isMatch === isMatch) last.text += character;
        else parts.push({ text: character, isMatch });
    });
    return parts;
}

// Keep lines that contain all search terms
function searchLines(lines, terms) {
    return lines.filter((line) => {
        line.folded ??= foldText(line.text);
        return terms.every((term) => line.folded.includes(term));
    });
}
