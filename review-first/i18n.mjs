import en from "./locales/en.json" with { type: "json" };
import de from "./locales/de.json" with { type: "json" };
import es from "./locales/es.json" with { type: "json" };
import fr from "./locales/fr.json" with { type: "json" };
import ja from "./locales/ja.json" with { type: "json" };
import ko from "./locales/ko.json" with { type: "json" };
import zh_CN from "./locales/zh_CN.json" with { type: "json" };
import zh_TW from "./locales/zh_TW.json" with { type: "json" };

export const locales = { en, de, es, fr, ja, ko, zh_CN, zh_TW };
let strings = en;
export function setLanguage(language) {
	const code = language?.replace("-", "_");
	strings = Object.hasOwn(locales, code) ? locales[code] : en;
}
export function msg(key, n) {
	const text = strings[key] ?? en[key];
	return n === undefined ? text : text.replace("{n}", String(n));
}
export function count(n, kind) {
	const plural = { project: "projectCount", machine: "machineCount" }[kind] || kind + "s";
	return msg(n === 1 ? kind : plural, n);
}
