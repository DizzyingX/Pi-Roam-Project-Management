import { Button, Drawer } from "@earendil-works/elanor-react";
import { defineFacet, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { plugin, TaskAltIcon, useLinks, useMe, usePageView, useSheet } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { FileLinks } from "@earendil-works/pi-roam/v1/web/files";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import { projects } from "../plugin.ts";
import css from "./projects.module.css";
import { Projects } from "./projects.tsx";

const messages = projects.messages({ en: { title: "项目管理" }, de: { title: "Projektmanagement" } });
// Keep the existing token: previously opened tabs should not become orphaned on upgrade.
const pane = plugin("pi-roam.project-management").sidePart<undefined>("overview-pane");

function Pane({ session }: { session: SessionId }) {
	const location = useConversationLocation(session, undefined);
	if (location.kind === "loading") return null;
	const key = location.kind === "ready" ? JSON.stringify(location.chosen) : "unavailable";
	return (
		<FileLinks session={session}>
			<Projects key={key} workspace={session} session />
		</FileLinks>
	);
}

/** The rail is outside SessionSideProvider. Address Coding's side part through
 * its native route so it focuses an existing tab or places one beside Chat. */
export function RailEntry() {
	const me = useMe();
	const page = usePageView();
	const links = useLinks();
	const sheet = useSheet();
	const [editing, setEditing] = useState(false);
	if (me?.kind !== "person" || !me.owner) return null;
	const current = page.kind === "app" ? page.path.at(-1) : undefined;
	const session = current?.kind === SessionWorkspace.name ? current.workspace : undefined;
	const workspace = current?.kind === Project.name ? current.workspace : undefined;
	const open = sheet.isOpen("projects");
	const selected = page.kind === "app" && page.piece[0] === "~side" && page.piece[1] === pane.part;
	function show() {
		if (session) {
			links.open(
				{ kind: "workspace", workspace: session },
				{ kind: "app", app: CodingApp, piece: ["~side", pane.part] },
			);
			return;
		}
		// No session (Coding start or project page) means there is no pane grid yet.
		sheet.open("projects");
	}
	return (
		<>
			<Button
				hierarchy="tertiary"
				data-projects-rail=""
				aria-pressed={open || selected}
				iconStart={<TaskAltIcon />}
				onClick={show}
			>
				项目管理
			</Button>
			{open && (
				<Drawer.Root
					open
					swipeDirection="right"
					onOpenChange={(next) => {
						if (!next && !editing) sheet.close();
					}}
				>
					<Drawer.Portal>
						<Drawer.Backdrop />
						<Drawer.Viewport className={css.drawerViewport}>
							<Drawer.Popup className={css.drawer}>
								<div className={css.drawerHead}>
									<Drawer.Title>项目管理</Drawer.Title>
									<Button hierarchy="tertiary" disabled={editing} onClick={sheet.close}>
										关闭
									</Button>
								</div>
								<Projects key={workspace} workspace={workspace} editing={setEditing} />
							</Drawer.Popup>
						</Drawer.Viewport>
					</Drawer.Portal>
				</Drawer.Root>
			)}
		</>
	);
}
export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(CodingRailSections, [{ slot: "header", order: 3, part: projects.id("rail"), component: RailEntry }]);
	self.contribute(SessionParts, [
		sidePart({
			token: pane,
			title: messages.message("title"),
			icon: TaskAltIcon,
			component: Pane,
			placement: "beside",
			keepMounted: true,
		}),
	]);
});
