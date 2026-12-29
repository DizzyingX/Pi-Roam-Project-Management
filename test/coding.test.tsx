import assert from "node:assert/strict";
import { it } from "node:test";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { PageView, usePageView } from "@earendil-works/pi-roam/v1/web";
import { samplePath } from "./fixture.node.ts";

function Coding() {
	const page = usePageView();
	return page.kind === "app" ? <PageView current page={page} /> : null;
}
it("adds a project management entry to Coding, even without an open session", async () => {
	const page = await componentPage({ as: "owner", address: "/?app=pi.coding.app" });
	page.render(<Coding />);
	await page.loaded();
	await page.user.click(await page.screen.findByRole("button", { name: "项目管理" }));
	await page.screen.findByText("项目中心");
	await page.user.click(await page.screen.findByText("关闭"));
});
it("opens once beside a live conversation and keeps Coding selected", async () => {
	const page = await componentPage({
		as: "owner",
		address: async ({ pi, person }, things) => {
			const by = { kind: "person" as const, person };
			const p = await things.makeWorkspace({
				kind: Project.name,
				workspace: pi,
				name: "业务项目",
				input: { folder: await samplePath() },
				by,
			});
			const s = await things.makeWorkspace({
				kind: SessionWorkspace.name,
				workspace: p,
				name: "联调",
				input: {},
				by,
			});
			return `/w/${pi}/${p}/${s}?app=pi.coding.app`;
		},
	});
	page.render(<Coding />);
	await page.loaded();
	const rail = await page.screen.findByRole("button", { name: "项目管理" });
	await page.user.click(rail);
	await page.screen.findByText("订单导出");
	await page.loaded();
	assert.ok(location.pathname.includes("~side/pi-roam.project-management.overview-pane"), location.pathname);
	assert.ok(document.querySelector("[data-coding-session]"));
	await page.user.click(rail);
	await page.loaded();
	assert.equal(document.querySelectorAll("table").length, 1);
});
it("does not register an independent project app", async () => {
	const page = await componentPage({ as: "owner", address: "/?app=pi.coding.app" });
	function CheckApps() {
		const shown = usePageView();
		return shown.kind === "app" ? <div>{[...shown.apps.byId.keys()].join(" ")}</div> : null;
	}
	page.render(<CheckApps />);
	await page.loaded();
	const apps = await page.screen.findByText(/pi\.coding\.app/);
	assert.ok(!apps.textContent?.includes("pi-roam.project-management.app"));
});
