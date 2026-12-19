import { describe, expect, it } from "vitest";
import { splitApostrophes } from "./apostrophes";

const plain = (text: string) => ({ text, apostrophe: false });
const mark = { text: "’", apostrophe: true };

describe("splitApostrophes", () => {
  it("returns no runs for an empty string", () => {
    expect(splitApostrophes("")).toEqual([]);
  });

  it("leaves text with no apostrophe as one run", () => {
    expect(splitApostrophes("Open questions")).toEqual([plain("Open questions")]);
  });

  it("marks one apostrophe and makes a straight one curly", () => {
    expect(splitApostrophes("What's Next")).toEqual([plain("What"), mark, plain("s Next")]);
  });

  it("marks a curly apostrophe as it is", () => {
    expect(splitApostrophes("What’s Next")).toEqual([plain("What"), mark, plain("s Next")]);
  });

  it("marks several", () => {
    expect(splitApostrophes("Don't stop, it's Ana's")).toEqual([plain("Don"), mark, plain("t stop, it"), mark, plain("s Ana"), mark, plain("s")]);
  });

  it("marks an apostrophe at the end of the text, as in a plural possessive", () => {
    expect(splitApostrophes("The clients'")).toEqual([plain("The clients"), mark]);
  });

  it("leaves a quote at the start alone", () => {
    expect(splitApostrophes("'Next' list")).toEqual([plain("'Next' list")]);
  });

  it("leaves straight and curly quotation marks alone, closing quote included", () => {
    expect(splitApostrophes("Ask 'who pays' first")).toEqual([plain("Ask 'who pays' first")]);
    expect(splitApostrophes("Ask ‘who pays’ first")).toEqual([plain("Ask ‘who pays’ first")]);
  });

  it("still marks an apostrophe inside a quotation", () => {
    expect(splitApostrophes("'what's next'")).toEqual([plain("'what"), mark, plain("s next'")]);
  });
});
