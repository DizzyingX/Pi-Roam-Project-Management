import { arr, bool, int, method, obj, opt, Server, str, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { projects } from "../plugin.ts";
export const directory = projects.selection("directory", {
	kinds: [Project],
	depth: "everything",
	sort: [{ by: "touchedAt", dir: "desc" }],
});
const path = str({ min: 1, max: 4096 });
const at = { root: path, rev: opt(str({ max: 64 })) };
const snapshot = obj({ requirements: str(), files: arr(str()), warnings: arr(str()) });
const selection = obj({
	root: path,
	state: str(),
	message: str(),
	title: str(),
	legacy: bool(),
	folder: str(),
	git: str(),
});
const created = obj({ root: path, commit: str(), skipped: arr(str()) });
const commit = obj({ hash: str(), date: str(), subject: str(), parents: arr(str()), tags: arr(str()) });
export const Reader = projects.remote("reader", {
	version: 5,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { label: str() },
	methods: {
		device: method(obj({}), MachineId),
		locate: method(obj({ workspace: WorkspaceId, session: opt(bool()) }), obj({ roots: arr(path) })),
		requirements: method(obj(at), obj({ text: str(), legacy: bool() })),
		selectProject: method(obj({ root: path }), selection),
		inspectParent: method(obj({ parent: path }), obj({ parent: path, nextId: str(), git: str() })),
		createProject: method(
			obj({ parent: path, id: str({ min: 1, max: 4 }), name: str({ min: 1, max: 120 }), git: bool() }),
			created,
		),
		addGuide: method(obj({ root: path, message: str({ min: 1, max: 500 }) }), str()),
		beginEdit: method(obj({ root: path }), obj({ base: str(), text: str() })),
		saveEdit: method(
			obj({
				root: path,
				base: str({ min: 1, max: 4096 }),
				edits: arr(arr(str({ max: 524288 }), { min: 11, max: 11 }), { min: 1, max: 999 }),
				message: str({ min: 1, max: 500 }),
			}),
			str(),
		),
		snapshot: method(obj(at), snapshot),
		history: method(obj({ root: path }), arr(commit)),
		related: method(
			obj({ ...at, ids: arr(str({ max: 7 }), { max: 40 }) }),
			obj({ files: arr(str()), skipped: int() }),
		),
		document: method(obj({ ...at, path }), str()),
	},
});
