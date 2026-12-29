import {
	type Ctx,
	constant,
	defineFacet,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { admitOwner, callerOfPrincipal, OneThing, serveSelections, Things } from "@earendil-works/pi-roam/v1/server";
import { checkMachine, machineAnswer } from "@earendil-works/pi-roam/v1/server/environments";
import { foldersNow, PlaceFoldersOf } from "@earendil-works/pi-roam/v1/server/files";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { directory, Reader } from "./contract.ts";
import {
	addMaintenanceGuide,
	beginEdit,
	createProject,
	inspectParent,
	projectRoot,
	readFileText,
	readHistory,
	readRequirements,
	readSnapshot,
	relatedFiles,
	saveEdit,
	selectProject,
} from "./repository.ts";

// No store, jobs or agent endpoints. This device only. Owner admission is live;
// also verify the machine tick at call time, not just when opening the tab.
export default defineFacet((host) => {
	serveSelections(host, [directory]);
	host.serve(
		Reader,
		(_params, principal) => {
			const caller = callerOfPrincipal(principal);
			async function authorize(ctx: Ctx<PiRoamPrincipal>, at?: WorkspaceId) {
				const machine = (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value;
				if (!machine || caller.kind !== "person") throw forbidden("仅限本机所有者使用");
				const things = await ctx.get(Things, {});
				checkMachine(
					machine,
					caller,
					await machineAnswer(things, at ?? (await things.pi({}, ctx)), machine, caller, ctx),
				);
				return machine as MachineId;
			}
			async function perform<T>(ctx: Ctx<PiRoamPrincipal>, fn: () => Promise<T>) {
				await authorize(ctx);
				try {
					return await fn();
				} catch (e) {
					throw invalid("args", e instanceof Error ? e.message : "项目操作失败");
				}
			}
			return {
				label: constant("Pi-Roam-Project-Management"),
				device: (_, ctx) => authorize(ctx),
				async locate({ workspace, session }, ctx) {
					const machine = await authorize(ctx, workspace);
					if (session) {
						const folders = await foldersNow(await ctx.get(PlaceFoldersOf, { workspace, machine }), ctx);
						return { roots: [...new Set(folders.map(projectRoot))] };
					}
					const preset = (await nearestDefaults(workspace, ctx)).location;
					const paths =
						preset?.kind === "folder" && preset.location.machine === machine ? [preset.location.folder] : [];
					return { roots: [...new Set(paths.map(projectRoot))] };
				},
				selectProject: ({ root }, ctx) => perform(ctx, () => selectProject(root)),
				inspectParent: ({ parent }, ctx) => perform(ctx, () => inspectParent(parent)),
				createProject: ({ parent, id, name, git }, ctx) => perform(ctx, () => createProject(parent, id, name, git)),
				addGuide: ({ root, message }, ctx) => perform(ctx, () => addMaintenanceGuide(root, message)),
				requirements: ({ root, rev }, ctx) => perform(ctx, () => readRequirements(root, rev)),
				beginEdit: ({ root }, ctx) => perform(ctx, () => beginEdit(root)),
				saveEdit: ({ root, base, edits, message }, ctx) => perform(ctx, () => saveEdit(root, base, edits, message)),
				snapshot: ({ root, rev }, ctx) => perform(ctx, () => readSnapshot(root, rev)),
				history: ({ root }, ctx) => perform(ctx, () => readHistory(root)),
				related: ({ root, rev, ids }, ctx) => perform(ctx, () => relatedFiles(root, rev, ids)),
				document: ({ root, rev, path }, ctx) => perform(ctx, () => readFileText(root, path, rev)),
			};
		},
		{ admit: admitOwner },
	);
});
