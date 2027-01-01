import { describe, expect, it } from "vitest";
import { bodyOf, idListOf, pickDefinedFields } from "./request-body";

describe("pickDefinedFields", () => {
  it("keeps listed fields that are present and drops everything else", () => {
    const body = { name: "Rent", order: 2, pk: "USER#someone-else", note: undefined };
    expect(pickDefinedFields(body, ["name", "order", "note"])).toEqual({
      name: "Rent",
      order: 2,
    });
  });

  it("keeps falsy values that are explicitly set", () => {
    expect(pickDefinedFields({ completed: false, order: 0 }, ["completed", "order"])).toEqual({
      completed: false,
      order: 0,
    });
  });
});

describe("bodyOf", () => {
  it("treats a missing body as empty", () => {
    expect(bodyOf(undefined)).toEqual({});
  });
});

describe("idListOf", () => {
  it("returns the ids without repeats", () => {
    expect(idListOf(["a", "b", "a"], "must be ids")).toEqual(["a", "b"]);
  });

  it("rejects anything but a list of text, with the caller's message", () => {
    for (const bad of [undefined, "a", [1], ["a", null]]) expect(() => idListOf(bad, "ids must be a list")).toThrow("ids must be a list");
  });

  it("holds a list to its limit and to the allowed ids", () => {
    expect(() => idListOf(["a", "b", "c"], "too many", { max: 2 })).toThrow("too many");
    expect(() => idListOf(["a", "z"], "only a or b", { allowed: ["a", "b"] })).toThrow("only a or b");
    expect(idListOf(["b"], "only a or b", { allowed: ["a", "b"] })).toEqual(["b"]);
  });
});
