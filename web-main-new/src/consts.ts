// Links shared by the top bar, the side rails and the footer. An item without href shows dimmed until it has a page.

export const socials = [
	{ name: "GitHub", url: "https://github.com/qwrtsdev", icon: "fa7-brands/github" },
	{ name: "LinkedIn", url: "https://www.linkedin.com/in/qwrtsdev/", icon: "fa7-brands/linkedin" },
	{ name: "YouTube", url: "https://youtube.com/qwertyx", icon: "fa7-brands/youtube" },
	{ name: "TikTok", url: "https://tiktok.com/@sillyqwrts", icon: "fa7-brands/tiktok" },
	{ name: "Instagram", url: "https://instagram.com/qwrrrrts", icon: "fa7-brands/instagram" },
];

const url = (name: string) => socials.find((s) => s.name === name)?.url;

export const siteNav: { label: string; href?: string }[] = [
	{ label: "/home", href: "/" },
	{ label: "/works" },
	{ label: "/blogs", href: "/blogs/" },
	{ label: "/music", href: "/music/" },
];

export const elsewhere: { label: string; href?: string }[] = [
	{ label: "resume" },
	{ label: "@linkedin", href: url("LinkedIn") },
	{ label: "@github", href: url("GitHub") },
	{ label: "@instagram", href: url("Instagram") },
	{ label: "@youtube", href: url("YouTube") },
];

/** Is this nav link the current section? Same rule on the server and in the browser after a page change. */
export const isCurrent = (href: string, path: string) => (href === "/" ? path === "/" : path.startsWith(href));
