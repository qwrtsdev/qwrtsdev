export const social = {
	GitHub: "https://github.com/qwrtsdev",
	LinkedIn: "https://www.linkedin.com/in/qwrtsdev/",
	YouTube: "https://youtube.com/qwertyx",
	TikTok: "https://tiktok.com/@sillyqwrts",
	Instagram: "https://instagram.com/qwrrrrts",
};

/** An entry without href shows dimmed until it has a page. */
export type NavLink = { label: string; href?: string };

export const siteNav: NavLink[] = [
	{ label: "/home", href: "/" },
	{ label: "/works" },
	{ label: "/blogs", href: "/blogs/" },
	{ label: "/music", href: "/music/" },
	{ label: "/gallery", href: "/gallery/" },
];

export const elsewhere: NavLink[] = [
	{ label: "resume" },
	{ label: "@linkedin", href: social.LinkedIn },
	{ label: "@github", href: social.GitHub },
	{ label: "@instagram", href: social.Instagram },
	{ label: "@youtube", href: social.YouTube },
];

/** Used on the server and again in the browser after a page change (Base.astro). */
export const isCurrent = (href: string, path: string) => (href === "/" ? path === "/" : path.startsWith(href));

/** Always Thai (Buddhist year), Bangkok time: "21 ธ.ค. 2569". */
export const formatDate = (d: Date) => d.toLocaleDateString("th-TH", { dateStyle: "medium", timeZone: "Asia/Bangkok" });

/** Today in Bangkok as YYYY-MM-DD: posts dated later aren't live yet. */
export const bangkokToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());

export const NOTION_VERSION = "2026-03-11";
