// Run with `npm test` (Node's built-in test runner; Node >= 23.6 runs .ts directly).
import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify, normalizeSlugInput, resolveSourceFieldName, getFieldValue, decideOnTitleChange, decideOnLoad } from "./slug.ts";

test("slugify: titles from the Recipe model", () => {
	assert.equal(slugify("Cookies and Cream Pancakes "), "cookies-and-cream-pancakes");
	assert.equal(slugify("Funghi & Truffle Calzone"), "funghi-truffle-calzone");
	assert.equal(slugify("Savory Besto (Pesto)  Snowflake Pull-Apart Wreath"), "savory-besto-pesto-snowflake-pull-apart-wreath");
	assert.equal(slugify("  Crème Brûlée Pizza  "), "creme-brulee-pizza");
	assert.equal(slugify(""), "");
	assert.equal(slugify(null), "");
});

test("slugify keeps underscores, so existing slugs aren't rewritten", () => {
	assert.equal(slugify("breakfast_pancakes"), "breakfast_pancakes");
});

test("normalizeSlugInput: hyphens and spaces can be typed", () => {
	// Simulate typing "berries and cream" one key at a time, as the field receives it
	let value = "";
	for (const ch of "berries and cream") value = normalizeSlugInput(value + ch);
	assert.equal(value, "berries-and-cream");

	assert.equal(normalizeSlugInput("berries-"), "berries-"); // the old field turned this into "berries"
	assert.equal(normalizeSlugInput("berries "), "berries-");
	assert.equal(normalizeSlugInput("-berries"), "berries");
	assert.equal(normalizeSlugInput("Berries & Cream"), "berries-cream");
	assert.equal(slugify(normalizeSlugInput("berries-")), "berries"); // trailing "-" goes on blur
});

test("resolveSourceFieldName: first text field in model order, never the slug", () => {
	const recipe = [
		{ FieldName: "URLSlug", FieldType: "Custom", ItemOrder: 1 },
		{ FieldName: "Difficulty", FieldType: "DropdownList", ItemOrder: 5 },
		{ FieldName: "RecipeName", FieldType: "Text", ItemOrder: 0 },
		{ FieldName: "HeroDescription", FieldType: "LongText", ItemOrder: 3 },
	];
	assert.equal(resolveSourceFieldName(recipe, null, "URLSlug"), "RecipeName");
	assert.equal(resolveSourceFieldName([{ FieldName: "Slug", FieldType: "Text", ItemOrder: 0 }, { FieldName: "Title", FieldType: "Text", ItemOrder: 1 }], null, "slug"), "Title");
	assert.equal(resolveSourceFieldName(null, { uRLSlug: "", recipeName: "Fried Eggs", ingredients: '{"blocks":[]}' }, "URLSlug"), "recipeName");
	assert.equal(resolveSourceFieldName(null, null, "URLSlug"), null);
});

test("getFieldValue is case-insensitive", () => {
	assert.equal(getFieldValue({ uRLSlug: "fried-eggs" }, "URLSlug"), "fried-eggs");
	assert.equal(getFieldValue({ RecipeName: "Fried Eggs" }, "recipeName"), "Fried Eggs");
	assert.equal(getFieldValue({}, "URLSlug"), "");
});

test("decideOnTitleChange: new items follow the title", () => {
	assert.deepEqual(decideOnTitleChange({ isNew: true, currentSlug: "", newTitle: "Farmer Pancakes " }), { action: "set", slug: "farmer-pancakes" });
	assert.deepEqual(decideOnTitleChange({ isNew: true, currentSlug: "farmer", newTitle: "Farmer Pancakes" }), { action: "set", slug: "farmer-pancakes" });
	assert.deepEqual(decideOnTitleChange({ isNew: true, currentSlug: "farmer-pancakes", newTitle: "Farmer Pancakes" }), { action: "none" });
});

test("decideOnTitleChange: a saved item with an empty slug gets one (the 5 pancake recipes)", () => {
	assert.deepEqual(decideOnTitleChange({ isNew: false, currentSlug: "", newTitle: "Fiero Pancake Mix " }), { action: "set", slug: "fiero-pancake-mix" });
	assert.deepEqual(decideOnTitleChange({ isNew: false, currentSlug: "  ", newTitle: "Fiero Pancake Mix" }), { action: "set", slug: "fiero-pancake-mix" });
});

test("decideOnTitleChange: a saved item's slug is only suggested, never changed (the copied pizza)", () => {
	assert.deepEqual(
		decideOnTitleChange({ isNew: false, currentSlug: "neapolitan-cheese-pizza", newTitle: "Artisan Style Cheese Pizza" }),
		{ action: "suggest", slug: "artisan-style-cheese-pizza" }
	);
	assert.deepEqual(decideOnTitleChange({ isNew: false, currentSlug: "fried-eggs", newTitle: "Fried Eggs" }), { action: "none" });
	assert.deepEqual(decideOnTitleChange({ isNew: false, currentSlug: "fried-eggs", newTitle: "   " }), { action: "none" });
});

test("decideOnLoad: fills a saved item's empty slug, leaves everything else", () => {
	assert.deepEqual(decideOnLoad({ isNew: false, currentSlug: "", title: "Birthday Cake Pancakes " }), { action: "set", slug: "birthday-cake-pancakes" });
	assert.deepEqual(decideOnLoad({ isNew: false, currentSlug: "breakfast_pancakes", title: "Breakfast Pancakes" }), { action: "none" });
	assert.deepEqual(decideOnLoad({ isNew: true, currentSlug: "", title: "Anything" }), { action: "none" });
	assert.deepEqual(decideOnLoad({ isNew: false, currentSlug: "", title: "" }), { action: "none" });
});
