// Pure slug logic for the Slug field (components/SlugField.tsx), kept free of React and the
// Agility SDK so it can be tested directly: `npm test`.

const ACCENTS: [RegExp, string][] = [
	[/[àáâãäå]/g, "a"],
	[/æ/g, "ae"],
	[/ç/g, "c"],
	[/[èéêë]/g, "e"],
	[/[ìíîï]/g, "i"],
	[/ñ/g, "n"],
	[/[òóôõö]/g, "o"],
	[/œ/g, "oe"],
	[/[ùúûü]/g, "u"],
	[/[ýÿ]/g, "y"],
];

// Lowercase, transliterate accents, and turn whitespace and anything that isn't a word
// character, "-" or "@" into "-", collapsing runs. Underscores are kept, so existing
// slugs such as "breakfast_pancakes" are never rewritten.
const toSlugChars = (s: string): string => {
	let out = s.toLowerCase();
	for (const [pattern, replacement] of ACCENTS) out = out.replace(pattern, replacement);
	return out.replace(/\s/g, "-").replace(/[^\w\-@]/g, "-").replace(/-{2,}/g, "-");
};

/** A finished slug: what auto-generation and Re-Generate produce from a title. */
export const slugify = (s: string | null | undefined): string => {
	if (!s) return "";
	return toSlugChars(s.trim()).replace(/^-+|-+$/g, "");
};

/**
 * Normalize what an editor is typing into the slug box. Unlike slugify it keeps a trailing
 * "-": the old field ran the full slugify on every keystroke, which deleted a hyphen (or a
 * space, which becomes a hyphen) the moment it was typed, so multi-word slugs could not be
 * typed at all. The trailing "-" is removed on blur (slugify).
 */
export const normalizeSlugInput = (s: string | null | undefined): string => {
	if (!s) return "";
	return toSlugChars(s).replace(/^-+/, "");
};

type FieldSetting = { FieldName: string; FieldType: string; ItemOrder: number };

/**
 * The field the slug is generated from: the first Text/LongText field in the model's field
 * order that isn't the slug itself ("Title", "RecipeName", "Workshop Title", …). Without a
 * model, the first non-empty plain string value of the item.
 */
export const resolveSourceFieldName = (
	fieldSettings: FieldSetting[] | null | undefined,
	values: Record<string, unknown> | null | undefined,
	slugFieldName: string | null | undefined
): string | null => {
	const slugName = (slugFieldName || "").toLowerCase();

	if (fieldSettings?.length) {
		const source = [...fieldSettings]
			.sort((a, b) => a.ItemOrder - b.ItemOrder)
			.find((f) => (f.FieldType === "Text" || f.FieldType === "LongText") && f.FieldName.toLowerCase() !== slugName);
		if (source) return source.FieldName;
	}

	for (const [key, val] of Object.entries(values || {})) {
		if (key.toLowerCase() === slugName || key.startsWith("_") || key === "contentID" || key === "referenceName") continue;
		if (typeof val === "string" && val.trim() && !val.startsWith("{") && !val.startsWith("<")) return key;
	}
	return null;
};

/** Read a field value case-insensitively: the SDK's field name and the item's value keys can differ in case. */
export const getFieldValue = (values: Record<string, unknown> | null | undefined, name: string | null | undefined): string => {
	if (!values || !name) return "";
	const key = Object.keys(values).find((k) => k.toLowerCase() === name.toLowerCase());
	const val = key ? values[key] : undefined;
	return typeof val === "string" ? val : "";
};

export type SlugDecision =
	| { action: "set"; slug: string } // write the slug now
	| { action: "suggest"; slug: string } // offer it; the editor decides
	| { action: "none" };

/**
 * What to do with the slug when the title (source field) changes.
 *  - New (unsaved) item: the slug follows the title.
 *  - Saved item with an empty slug: fill it. Before, only new items were filled, so an item
 *    saved without a slug stayed without one, and its URL was the list's own page.
 *  - Saved item whose slug no longer matches the title: suggest the new one, but don't change
 *    it, since the item may be published and changing its URL breaks links. This is also how
 *    a copied item is caught: it keeps the original's slug until the editor accepts the new one.
 */
export const decideOnTitleChange = ({
	isNew,
	currentSlug,
	newTitle,
}: {
	isNew: boolean;
	currentSlug: string;
	newTitle: string;
}): SlugDecision => {
	const slug = slugify(newTitle);
	if (!slug) return { action: "none" };
	if (isNew || !currentSlug.trim()) return slug === currentSlug ? { action: "none" } : { action: "set", slug };
	return slug === currentSlug ? { action: "none" } : { action: "suggest", slug };
};

/** When the field loads: a saved item with no slug but a title gets one. */
export const decideOnLoad = ({
	isNew,
	currentSlug,
	title,
}: {
	isNew: boolean;
	currentSlug: string;
	title: string;
}): SlugDecision => {
	if (isNew || currentSlug.trim()) return { action: "none" };
	const slug = slugify(title);
	return slug ? { action: "set", slug } : { action: "none" };
};
