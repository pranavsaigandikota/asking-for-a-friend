/** How a post can look. Only these names are ever saved, so nobody can add their own code or pictures. */
export const COLORS = ["ink", "tide", "sky", "mint", "moss", "honey", "coral", "ember", "cherry", "rose", "lilac", "plum", "fog", "coal"] as const;
export const FLOWS = ["still", "ripple", "bubbles", "lava", "waves", "rain", "fizz", "marble", "aurora", "moon"] as const;
export const FONTS = ["round", "book", "sleek"] as const;
export type Look = { color: (typeof COLORS)[number]; flow: (typeof FLOWS)[number]; font: (typeof FONTS)[number] };
export const PLAIN: Look = { color: "tide", flow: "ripple", font: "round" };
