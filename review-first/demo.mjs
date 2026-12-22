import { Board } from "./board.mjs";
import { collect } from "./model.mjs";
import { dialArt, keyArt } from "./render.mjs";
import { writeFileSync } from "node:fs";
const now = Date.now(),
	ago = (n) => new Date(now - n * 60000).toISOString();
const b = new Board();
function env(label, project, tasks) {
	const rows = tasks.map(([title, status = "completed", extra = {}], i) => ({
		id: String(i),
		title,
		providerInstanceId: i % 2 ? "claude-work" : "codex",
		projectId: "proj",
		createdAt: ago(2000 + i),
		latestUserAuthoredMessageAt: ago(6 + i * 13),
		updatedAt: ago(5 + i),
		latestRunCompletedAt: ago(12 + i * 2),
		latestRunStartedAt: ago(i * 4 + 10),
		status,
		lastVisitedAt: ago(20),
		...extra,
	}));
	return {
		id: label,
		label,
		state: "ready",
		shell: {
			projects: new Map([["proj", { id: "proj", title: project }]]),
			threads: new Map(rows.map((r) => [r.id, r])),
		},
	};
}
const ms = [
	env("This Mac", "StreamDeck", [
		["Choose dial layout", "waiting", { pendingRuntimeRequest: { kind: "user_input", createdAt: ago(1) } }],
		["Polish the key labels", "running"],
		["Project overview", "completed", { pinnedAt: ago(9), lastVisitedAt: ago(1) }],
		["Check mobile layout", "completed", { lineage: { relationshipToParent: "subagent", parentThreadId: "1" } }],
	]),
	env("Builder", "Storefront", [
		["Review search results", "completed"],
		["Product image review", "completed", { pinnedAt: ago(50) }],
		["Check product variants", "running"],
	]),
	env("Studio", "Sandbox", []),
	env("Mini", "No project", []),
];
// Match the size of the trial dashboard using only synthetic metadata.
for (let n = 1; n <= 53; n++) {
	const id = "example-" + n;
	ms[0].shell.projects.set(id, { id, title: "Example " + n });
	if (n <= 42)
		ms[0].shell.threads.set(id, {
			id,
			projectId: id,
			title: "Sample result " + n,
			providerInstanceId: n % 3 ? "codex" : "claude",
			status: "completed",
			latestRunCompletedAt: ago(100 + n),
			lastVisitedAt: ago(10),
			createdAt: ago(200 + n),
		});
}
b.refresh(collect(ms, now));
function pages() {
	const result = [];
	for (let i = 0; i < b.view.pageCount; i++) {
		if (i) b.changePage(1);
		const { keys, dials, grid } = b.view;
		const start = b.page.offset;
		const range =
			b.page.kind === "projects"
				? "Projects " + (start + 1) + "–" + Math.min(start + 27, grid.length) + " of " + grid.length
				: "Home · Page " + (1 + start / 27) + " of " + b.view.pageCount;
		result.push({
			range,
			disabled: keys.slice(32).map((k) => !!k.disabled),
			keys: keys.slice(32).map((k) => keyArt(k, now)),
			lcd: dials.map(dialArt),
		});
	}
	return result;
}
const home = pages();
b.key(b.view.keys[33]);
const projects = pages();
const art = home[0].lcd;
const doc = `<!doctype html><html lang="en"><meta charset="utf-8"><style>body{margin:0;font:14px var(--font-sans,system-ui);color:var(--foreground,inherit)}main{max-width:920px;margin:auto;container-type:inline-size}p{font-size:12px;opacity:.8;margin:5px 0 12px}header{display:flex;align-items:center;gap:24px;margin:0 0 16px}header>div{flex:1}strong{font-variant-numeric:tabular-nums;font-size:16px}header p{margin:4px 0 0;line-height:1.45}nav{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;width:53%;min-width:280px}nav button{padding:0;border-radius:10px}nav button:disabled{cursor:default}nav button:enabled:hover{filter:brightness(1.3)}nav button:enabled:active{transform:scale(.94)}section{padding:16px;border-radius:var(--radius,13px);background:#1c232d;color:#f3f6fd;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:0}button{color:#cbd8e9;font:inherit;font-size:12px;background:transparent;padding:3px 0;border:0;cursor:pointer}button:focus-visible{outline:2px solid #62e7a9}svg{display:block;width:100%;height:auto}i{border:1px solid #0a0d12;border-radius:50%;display:grid;place-items:center;width:7cqw;height:7cqw;margin:12px auto;font-style:normal;font-weight:600;color:#fff;box-shadow:0 3px 5px #080c13,inset 0 2px 2px #ffffff44;background:linear-gradient(125deg,#525f6f,#202734)}[aria-pressed=true] i{border-color:#75e5bf;box-shadow:0 0 0 2px #1b2929,0 0 0 3px #75e5bf}article{margin-top:12px;line-height:1.6;font-size:13px;min-height:66px}article span{display:inline-block;min-width:58px;font-weight:600}article b{color:var(--success,inherit)}@container(max-width:580px){header{display:block}header>div{margin-bottom:8px}nav{width:100%;min-width:0}section{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px 0}i{width:11cqw;height:11cqw}article{min-height:110px}}</style><main><header><div><strong aria-live="polite"></strong><p>Try the four bottom-right keys. Select a dial below to see its controls. This example uses sample chats.</p></div><nav aria-label="Page controls"><button></button><button></button><button></button><button></button></nav></header><section>${art.map((a, i) => '<button aria-label="Dial ' + (i + 1) + '">' + a + "<i>" + (i + 1) + "</i></button>").join("")}</section><article></article></main><script>
const home=${JSON.stringify(home)}, projects=${JSON.stringify(projects)}
const nav=[...document.querySelectorAll('nav button')]
let homeIndex=0,projectIndex=0,listing=false
function draw(){
 const frame=listing?projects[projectIndex]:home[homeIndex]
 document.querySelector('strong').textContent=frame.range
 nav.forEach((button,i)=>{
  button.innerHTML=frame.keys[i]
  button.disabled=frame.disabled[i]
  button.setAttribute('aria-label',[listing?'Back':'Home','Projects','Previous page','Next page'][i])
 })
 document.querySelectorAll('section button').forEach((button,i)=>button.querySelector('svg').outerHTML=frame.lcd[i])
}
nav.forEach((button,i)=>button.onclick=()=>{
 if(button.disabled)return
 if(i===0){if(!listing)homeIndex=0;listing=false}
 else if(i===1){listing=true;projectIndex=0}
 else if(listing)projectIndex+=i===2?-1:1
 else homeIndex+=i===2?-1:1
 draw()
})
draw()
const notes=[
['Choose Needs input, Working, Waiting, Unread results, Failed or Done.','Clear the status filter.','Open Inbox, including alerts outside the filters.'],
['Choose an activity window from an hour to a week. Live work stays visible.','Clear the time window.','Advance up to the last page on long lists. On a single page, show recent chats.'],
['Filter the entire deck by machine. The display shows connections, chats and live work.','Clear the filter and return to Home.','Show each connected machine as a button.'],
['Browse results, including settled chats. Inside a project or family, stay within it.','Open the selected result.','Show results as buttons.'],
['Filter by the AI provider for each chat.','Show all providers.','Show all pins for the selected machine.'],
['Browse projects on the selected machines.','Return Home and keep the machine filter.','Show the project grid.']
];const buttons=[...document.querySelectorAll('section button')];buttons.forEach((button,i)=>button.onclick=()=>{buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));document.querySelector('article').innerHTML=notes[i].map((n,j)=>'<div><span>'+['Turn','Press','Touch'][j]+'</span>'+n+'</div>').join('')});buttons[0].click()
</script></html>`;
writeFileSync("dials.html", doc);
