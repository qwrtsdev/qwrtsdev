// The saved choice is applied before the first paint by the inline script in Base.astro's <head>.
export const systemDark = matchMedia("(prefers-color-scheme: dark)");

export const isDark = () =>
	(document.documentElement.dataset.theme ?? (systemDark.matches ? "dark" : "light")) === "dark";
