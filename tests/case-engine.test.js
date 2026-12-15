"use strict";

const assert = require("node:assert/strict");
const { categories, makeCase, publicCase, seededRandom, validateCase } = require("../src/case-engine.js");

const cases = [];
for (let index = 0; index < 500; index++) {
  const generated = makeCase({ random: seededRandom("test-case-" + index) });
  const validation = validateCase(generated);
  assert.equal(validation.valid, true, "case " + index + " is solvable: " + validation.errors.join(" "));
  assert.ok(generated.suspects.length >= 4 && generated.suspects.length <= 10);
  assert.equal(new Set(generated.suspects.map((suspect) => suspect.id)).size, generated.suspects.length);

  const culprit = generated.solution.culpritName;
  for (const clueId of generated.solution.coreClueIds) {
    const clue = generated.clues.find((entry) => entry.id === clueId);
    assert.ok(clue, "each primary clue exists");
    assert.ok(clue.detail.includes(culprit), "each primary clue supports the correct suspect");
  }
  const answerStripped = publicCase(generated);
  assert.equal(Object.hasOwn(answerStripped, "solution"), false);
  assert.equal(Object.hasOwn(answerStripped, "culpritId"), false);
  assert.equal(answerStripped.clues.some((clue) => Object.hasOwn(clue, "importance")), false);
  assert.equal(answerStripped.suspects.some((suspect) => Object.hasOwn(suspect, "redHerring")), false);
  cases.push(generated);
}

assert.equal(categories.length, 10, "all requested case categories are represented");
assert.ok(new Set(cases.map((entry) => entry.category)).size >= 9, "random generation uses a broad set of categories");
assert.ok(new Set(cases.map((entry) => entry.location)).size >= 8, "random generation uses varied locations");
assert.ok(new Set(cases.map((entry) => entry.solution.explanation)).size >= 450, "solutions vary across generated cases");

const missingPerson = makeCase({
  id: "missing-person-test",
  category: "Missing person",
  random: seededRandom("missing-person")
});
assert.ok(missingPerson.solution.explanation.includes("safe, non-violent disappearance"));

const seedOne = makeCase({ id: "stable-id", random: seededRandom("reproducible") });
const seedTwo = makeCase({ id: "stable-id", random: seededRandom("reproducible") });
assert.deepEqual(
  { title: seedOne.title, category: seedOne.category, location: seedOne.location, suspects: seedOne.suspects, clues: seedOne.clues, solution: seedOne.solution },
  { title: seedTwo.title, category: seedTwo.category, location: seedTwo.location, suspects: seedTwo.suspects, clues: seedTwo.clues, solution: seedTwo.solution },
  "seeded daily cases are reproducible"
);

console.log("Passed: 500 generated cases are solvable, varied, and keep the answer key out of the public case.");
