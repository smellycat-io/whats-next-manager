/** A piece of heading text; `apostrophe` runs take the logo's color (docs/BRAND.md). */
export interface TextRun {
  text: string;
  apostrophe: boolean;
}

const CURLY = "’";
const QUOTES = new Set(["'", CURLY]);
const OPENING_QUOTES = new Set(["'", "‘"]);
const WORD_CHARACTER = /[\p{L}\p{N}]/u;

function isWordCharacter(character: string | undefined): boolean {
  return character !== undefined && WORD_CHARACTER.test(character);
}

/**
 * Splits heading text into runs, marking each apostrophe. An apostrophe is a
 * straight or curly one inside a word ("What's"), or one ending a word when
 * no quotation is open ("the clients' plan"); straight ones become curly.
 * Quotation marks ('like this', ‘or this’) are left as typed.
 */
export function splitApostrophes(text: string): TextRun[] {
  const runs: TextRun[] = [];
  let plain = "";
  let quoteOpen = false;
  const characters = [...text];

  characters.forEach((character, index) => {
    const before = characters[index - 1];
    const after = characters[index + 1];
    if (OPENING_QUOTES.has(character) && !isWordCharacter(before) && isWordCharacter(after)) {
      quoteOpen = true;
      plain += character;
      return;
    }
    if (!QUOTES.has(character) || !isWordCharacter(before)) {
      plain += character;
      return;
    }
    const closesQuote = !isWordCharacter(after) && quoteOpen;
    if (closesQuote) {
      quoteOpen = false;
      plain += character;
      return;
    }
    if (plain) runs.push({ text: plain, apostrophe: false });
    runs.push({ text: CURLY, apostrophe: true });
    plain = "";
  });

  if (plain) runs.push({ text: plain, apostrophe: false });
  return runs;
}
