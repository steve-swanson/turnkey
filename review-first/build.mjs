import { locales, msg } from "./i18n.mjs";
import { build } from "esbuild";
import { Resvg } from "@resvg/resvg-js";
import { mkdirSync, writeFileSync, copyFileSync } from "node:fs";
const id = "com.steveswanson.reviewfirst",
	dir = id + ".sdPlugin";
const save = (f, obj) => writeFileSync(dir + "/" + f, JSON.stringify(obj, null, 2));
mkdirSync(dir, { recursive: true });
await build({
	entryPoints: ["core.ts"],
	outfile: "turnkey.mjs",
	bundle: true,
	platform: "node",
	format: "esm",
	tsconfigRaw: { compilerOptions: { target: "ES2022" } },
});
await build({
	entryPoints: ["plugin.mjs"],
	outfile: dir + "/plugin.js",
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node24",
});
copyFileSync("../LICENSE", dir + "/Turnkey-LICENSE.txt");
for (const license of ["lucide", "t3code"]) copyFileSync("../LICENSES/" + license + ".txt", dir + "/" + license + "-LICENSE.txt");
for (const [lang, words] of Object.entries(locales)) {
	save(lang + ".json", {
		Name: "Review First",
		Category: "Review First",
		Description: words.description,
		[id + ".key"]: { Name: words.keyName, Tooltip: words.keyHint },
		[id + ".dial"]: {
			Name: words.dialName,
			Tooltip: words.dialHint,
			Encoder: { TriggerDescription: { Rotate: words.browse, Push: words.push, Touch: words.touch } },
		},
	});
}
save("package.json", { type: "module", private: true });
save("strip.json", {
	$schema: "https://schemas.elgato.com/streamdeck/plugins/layout.json",
	id: id + ".strip",
	items: [{ key: "canvas", type: "pixmap", rect: [0, 0, 200, 100], zOrder: 0 }],
});
const icon = (size, mono) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">${mono ? "" : '<rect width="100" height="100" rx="22" fill="#122137"/>'}<path stroke="${mono ? "white" : "#79c4ff"}" stroke-width="9" stroke-linecap="round" fill="none" d="M21 25 H79 M21 50 H50 M21 75 H36"/><path stroke="${mono ? "white" : "#62e7a9"}" stroke-width="9" stroke-linejoin="round" stroke-linecap="round" fill="none" d="M54 69 L63 78 L83 53"/></svg>`;
for (const [name, size] of [
	["category", 28],
	["action", 20],
	["key", 144],
])
	writeFileSync(dir + "/" + name + ".svg", icon(size, name !== "key"));
for (const scale of [1, 2])
	writeFileSync(dir + "/plugin" + (scale === 2 ? "@2x" : "") + ".png", new Resvg(icon(256 * scale, false)).render().asPng());
const common = {
	Icon: "action",
	States: [{ Image: "key", ShowTitle: false }],
	SupportedInMultiActions: false,
};
save("manifest.json", {
	$schema: "https://schemas.elgato.com/streamdeck/plugins/manifest.json",
	UUID: id,
	Name: "Review First",
	Version: "1.1.1.0",
	Author: "steve-swanson",
	Description: msg("description"),
	Category: "Review First",
	Icon: "plugin",
	CategoryIcon: "category",
	CodePath: "plugin.js",
	SDKVersion: 3,
	Software: { MinimumVersion: "7.6" },
	OS: [{ Platform: "mac", MinimumVersion: "12" }],
	Nodejs: { Version: "24" },
	Actions: [
		{
			...common,
			Name: msg("keyName"),
			UUID: id + ".key",
			Controllers: ["Keypad"],
			Tooltip: msg("keyHint"),
		},
		{
			...common,
			Name: msg("dialName"),
			UUID: id + ".dial",
			Controllers: ["Encoder"],
			Tooltip: msg("dialHint"),
			Encoder: {
				layout: "strip.json",
				Icon: "action",
				TriggerDescription: { Rotate: msg("browse"), Push: msg("push"), Touch: msg("touch") },
			},
		},
	],
});
