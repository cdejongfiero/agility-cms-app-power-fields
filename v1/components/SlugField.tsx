import { useAgilityAppSDK, contentItemMethods, setHeight, openAlertModal } from "@agility/app-sdk";
import { useEffect, useState, useRef, useCallback } from "react";
import { FormInputWithAddons, INestedInputButtonProps, UnifiedIconName } from "@agility/plenum-ui";
import { FOCUS_EVENTS, handleFieldFocusEvent } from "@/methods/handleFieldFocusEvent";
import {
	slugify,
	normalizeSlugInput,
	resolveSourceFieldName,
	getFieldValue,
	decideOnTitleChange,
	decideOnLoad,
} from "@/utils/slug";

const BASE_HEIGHT = 50;
const WITH_SUGGESTION_HEIGHT = 84;

const URL_CHANGE_WARNING =
	"By changing the URL you could create broken links. We recommend you add in a URL redirection from the old URL to the new URL. Are you sure you wish to continue?";

const SlugField = () => {
	const { contentItem, field, fieldValue, contentModel } = useAgilityAppSDK();
	const slugFieldName: string | undefined = field?.name;

	const [CTAIcon, setCTAIcon] = useState<UnifiedIconName | undefined>(undefined);
	const [CTALabel, setCTALabel] = useState<string | undefined>("Re-Generate Slug");
	const [width, setWidth] = useState<number>(document.body.clientWidth);
	const [sourceFieldName, setSourceFieldName] = useState<string | null>(null);
	// A slug offered after the title of a saved item changed; applied only if the editor accepts
	const [suggestion, setSuggestion] = useState<string | null>(null);

	// Latest slug, readable from the field listener without re-subscribing on every change
	const slugRef = useRef<string>(fieldValue || "");
	slugRef.current = fieldValue || "";
	// The editor typed in the slug box: auto-generation must not overwrite it
	const typedByHandRef = useRef(false);
	const loadCheckedRef = useRef(false);

	const isNewContentItem = Boolean(contentItem && contentItem.contentID < 0);
	const hasBeenSaved = !isNewContentItem;

	const setSlug = useCallback(
		(value: string) => {
			if (!slugFieldName) return;
			slugRef.current = value;
			contentItemMethods.setFieldValue({ name: slugFieldName, value });
		},
		[slugFieldName]
	);

	// Resolve the source (title) field once the model or item is available
	useEffect(() => {
		if (sourceFieldName || (!contentModel && !contentItem)) return;
		const name = resolveSourceFieldName(contentModel?.FieldSettings, contentItem?.values, slugFieldName);
		if (!name) {
			console.warn("[SlugField] Could not resolve a source field for slug generation.", {
				contentModel: !!contentModel,
				contentItem: !!contentItem,
				slugField: slugFieldName,
			});
			return;
		}
		console.log(`[SlugField] Generating the slug from "${name}"`);
		setSourceFieldName(name);
	}, [contentModel, contentItem, slugFieldName, sourceFieldName]);

	// On load: a saved item with no slug gets one from its title. Before, only new items got a
	// slug, so an item saved without one kept an empty slug and had no page of its own.
	useEffect(() => {
		if (loadCheckedRef.current || !sourceFieldName || !contentItem) return;
		loadCheckedRef.current = true;
		const decision = decideOnLoad({
			isNew: contentItem.contentID < 0,
			currentSlug: slugRef.current || getFieldValue(contentItem.values, slugFieldName),
			title: getFieldValue(contentItem.values, sourceFieldName),
		});
		if (decision.action === "set") {
			console.log(`[SlugField] Slug was empty; set it to "${decision.slug}"`);
			setSlug(decision.slug);
		}
	}, [sourceFieldName, contentItem, slugFieldName, setSlug]);

	// Title changes. Subscribed once per source field: depending on contentItem (as before)
	// removed and re-added the listener on every edit.
	useEffect(() => {
		if (!sourceFieldName) return;

		contentItemMethods.addFieldListener({
			fieldName: sourceFieldName,
			onChange: async (title: string) => {
				const ci = (await contentItemMethods.getContentItem?.()) ?? null;
				const isNew = (ci?.contentID ?? -1) < 0;
				const decision = decideOnTitleChange({
					// A slug the editor typed is theirs: suggest instead of overwriting it
					isNew: isNew && !typedByHandRef.current,
					currentSlug: slugRef.current || getFieldValue(ci?.values, slugFieldName),
					newTitle: title || "",
				});
				if (decision.action === "set") {
					setSlug(decision.slug);
					setSuggestion(null);
				} else {
					setSuggestion(decision.action === "suggest" ? decision.slug : null);
				}
			},
		});

		return () => {
			contentItemMethods.removeFieldListener({ fieldName: sourceFieldName });
		};
	}, [sourceFieldName, slugFieldName, setSlug]);

	// Height: room for the suggestion line when it shows
	useEffect(() => {
		setHeight({ height: suggestion ? WITH_SUGGESTION_HEIGHT : BASE_HEIGHT });
	}, [suggestion]);

	useEffect(() => {
		const handleResize = () => setWidth(document.body.clientWidth);
		window.addEventListener("resize", handleResize);
		return () => window.removeEventListener("resize", handleResize);
	}, []);

	// Update CTA button display
	useEffect(() => {
		if (hasBeenSaved) {
			setCTAIcon("RefreshIcon");
			setCTALabel(width < 400 ? undefined : "Re-Generate Slug");
		} else {
			setCTAIcon(undefined);
			setCTALabel(undefined);
		}
	}, [hasBeenSaved, width]);

	const confirmUrlChange = (title: string, okButtonText: string, onConfirm: () => void | Promise<void>) => {
		openAlertModal({
			title,
			message: URL_CHANGE_WARNING,
			okButtonText,
			cancelButtonText: "Cancel",
			iconName: "QuestionMarkCircleIcon",
			callback: async (ok: boolean) => {
				if (ok) await onConfirm();
			},
		});
	};

	const handleCTAClick = () => {
		if (!hasBeenSaved) return;
		confirmUrlChange("Re-Generate Slug", "Re-Generate", async () => {
			// Read the title fresh at click time rather than relying on listener state
			const ci = await contentItemMethods.getContentItem?.();
			const name = sourceFieldName || resolveSourceFieldName(contentModel?.FieldSettings, ci?.values, slugFieldName);
			const slug = slugify(getFieldValue(ci?.values, name));
			if (!slug) {
				console.warn("[SlugField] Re-Generate: the title field is empty");
				return;
			}
			setSlug(slug);
			setSuggestion(null);
		});
	};

	const applySuggestion = () => {
		if (!suggestion) return;
		const slug = suggestion;
		confirmUrlChange("Update URL Slug", "Update", () => {
			setSlug(slug);
			setSuggestion(null);
		});
	};

	const formInputBTNProps: INestedInputButtonProps = {
		onClick: handleCTAClick,
		ctaLabel: CTALabel,
		icon: {
			icon: CTAIcon,
			className: "h-5 w-5 text-gray-400",
		},
		align: "right",
		onFocus: () => {
			handleFieldFocusEvent({ eventName: FOCUS_EVENTS.FOCUS });
		},
		onBlur: () => {
			handleFieldFocusEvent({ eventName: FOCUS_EVENTS.BLUR });
		},
		disabled: !hasBeenSaved,
	};

	return (
		<div className="flex flex-col gap-1">
			<div className="w-full p-1">
				<FormInputWithAddons
					type={"text"}
					value={fieldValue}
					name={slugFieldName || ""}
					handleChange={(value: string) => {
						// Light normalization while typing, so "-" and spaces can be typed;
						// the full clean-up (trailing "-") happens on blur
						typedByHandRef.current = true;
						setSlug(normalizeSlugInput(value));
					}}
					onFocus={() => {
						handleFieldFocusEvent({ eventName: FOCUS_EVENTS.FOCUS });
					}}
					onBlur={() => {
						handleFieldFocusEvent({ eventName: FOCUS_EVENTS.BLUR });
						if (!typedByHandRef.current) return;
						const finished = slugify(slugRef.current);
						if (finished !== slugRef.current) setSlug(finished);
						if (finished === suggestion) setSuggestion(null);
					}}
					addonBTN={formInputBTNProps}
				/>
			</div>
			{suggestion && (
				<div className="flex items-center gap-2 px-1 text-sm text-gray-600">
					<span className="truncate">
						The title changed. Use <code className="text-gray-800">{suggestion}</code>?
					</span>
					<button type="button" className="font-medium text-purple-600 hover:underline" onClick={applySuggestion}>
						Use
					</button>
					<button type="button" className="text-gray-500 hover:underline" onClick={() => setSuggestion(null)}>
						Dismiss
					</button>
				</div>
			)}
		</div>
	);
};

export default SlugField;
