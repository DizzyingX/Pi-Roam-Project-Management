import { Button, ButtonLink, Checkbox, Input, Text } from "@earendil-works/elanor-react";
import { arr, PI_WORKSPACE, str, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import {
	AddIcon,
	type Held,
	Popover,
	plugin,
	useAction,
	useComponent,
	useHeld,
	useLinks,
	usePageSlot,
	useSelection,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { FolderPicker } from "@earendil-works/pi-roam/v1/web/files";
import { type FormEvent, useEffect, useState } from "react";
import { Board } from "./board.tsx";
import { directory, Reader } from "./contract.ts";
import css from "./projects.module.css";

const shortcuts = plugin("pi-roam.project-management").pageSlot<readonly string[]>("project-shortcuts", {
	initial: [],
	stored: { version: 1, schema: arr(str({ min: 1, max: 4096 })) },
});
export type Access = Held<typeof Reader>;
type Props = { workspace?: WorkspaceId; session?: boolean; editing?: (value: boolean) => void };
export function Projects(props: Props) {
	const hold = useHeld(Reader, {}, ["label"]);
	return (
		<section className={css.shell} aria-label={hold.kind === "ready" ? hold.held.data.label : undefined}>
			{hold.kind === "ready" ? (
				<Browser held={hold.held} {...props} key={props.workspace ?? "center"} />
			) : (
				<Text>
					{hold.kind === "loading"
						? "读取中…"
						: hold.kind === "failed"
							? hold.error
							: "仅 Pi 所有者可以浏览本机项目。"}
				</Text>
			)}
		</section>
	);
}
function Browser({ held, workspace, session, editing }: Props & { held: Access }) {
	const [saved, setSaved] = usePageSlot(shortcuts);
	function pin(path: string) {
		setSaved((old) => (old.includes(path) ? old : [path, ...old]));
	}
	const [root, setRoot] = useState(""),
		[lookup, setLookup] = useState(workspace),
		[manual, setManual] = useState<string[]>([]);
	const { overlap } = useAction(held.plain);
	const probe = useAction(held.plain);
	// Returns an error to the picker without leaving it. Only ready projects can be opened; new projects use 新建项目.
	async function inspectAndOpen(path: string): Promise<string> {
		const res = await probe.run((ctx) => held.plain.selectProject({ root: path }, ctx));
		if (res.kind === "failed") return res.error;
		if (res.kind !== "done") return "";
		const choice = res.value;
		if (choice.state !== "ready") return choice.message || "无法打开项目目录";
		pin(choice.root);
		setRoot(choice.root);
		return "";
	}
	useEffect(() => {
		if (!lookup) return;
		let live = true;
		void overlap(async (ctx) => {
			const { roots } = await held.plain.locate(
				{ workspace: lookup, session: !!session && lookup === workspace },
				ctx,
			);
			const root = roots.length === 1 ? roots[0] : undefined;
			if (root) {
				const choice = await held.plain.selectProject({ root }, ctx);
				return { root, choice, roots };
			}
			return { root: undefined, choice: undefined, roots };
		}).then((res) => {
			if (!live) return;
			setLookup(undefined);
			if (res.kind === "failed") return;
			if (res.value.root && res.value.choice) {
				setRoot(res.value.root);
			} else if (res.value.roots.length > 1) setManual(res.value.roots);
		});
		return () => {
			live = false;
		};
	}, [lookup, held, overlap, session, workspace]);
	if (root)
		return (
			<Board
				pin={saved.includes(root) ? undefined : () => pin(root)}
				editing={editing}
				key={root}
				held={held}
				root={root}
				leave={() => setRoot("")}
			/>
		);
	if (lookup) return <Text>正在定位项目…</Text>;
	return (
		<Center
			held={held}
			saved={saved}
			remove={(p) => setSaved((old) => old.filter((x) => x !== p))}
			select={(path) => inspectAndOpen(path)}
			folders={manual}
			created={(path) => {
				pin(path);
				setRoot(path);
			}}
		/>
	);
}
function NewProject({ held, back, done }: { held: Access; back: () => void; done: (path: string) => void }) {
	const deviceAction = useAction(held.plain);
	const inspect = useAction(held.plain);
	const action = useAction(held.plain);
	const [device, setDevice] = useState<MachineId>();
	const [info, setInfo] = useState<{ parent: string; nextId: string; git: string }>();
	const [checking, setChecking] = useState(false);
	const [problem, setProblem] = useState("");
	const [id, setId] = useState("");
	const [name, setName] = useState("");
	const [git, setGit] = useState(true);
	const global = useWorkspace(PI_WORKSPACE, ["info"]);
	const Picker = useComponent(FolderPicker);
	const ws = global.kind === "ready" ? global.held.data.info.workspace : undefined;
	async function choose(path: string) {
		setDevice(undefined);
		setProblem("");
		setChecking(true);
		const res = await inspect.run((ctx) => held.plain.inspectParent({ parent: path }, ctx));
		setChecking(false);
		if (res.kind === "done") {
			setInfo(res.value);
			setId(res.value.nextId);
			setGit(res.value.git === "new");
		} else if (res.kind === "failed") setProblem(res.error);
	}
	async function submit(e: FormEvent) {
		e.preventDefault();
		if (!info || action.pending || !id.trim() || !name.trim()) return;
		setProblem("");
		const res = await action.run((ctx) =>
			held.plain.createProject(
				{
					parent: info.parent,
					id: id.trim().toUpperCase(),
					name: name.trim(),
					git: git && info.git === "new",
				},
				ctx,
			),
		);
		if (res.kind === "done") done(res.value.root);
		else if (res.kind === "failed") setProblem(res.error);
	}
	if (device && Picker && ws)
		return (
			<>
				<div className={css.bar}>
					<h1>选择上级目录</h1>
					<Button hierarchy="tertiary" onClick={() => setDevice(undefined)}>
						取消
					</Button>
				</div>
				<Text>选择用来存放新项目的目录，新项目会创建在该目录下面的 PXX-项目名称 文件夹中。</Text>
				<Picker
					workspace={ws}
					machine={device}
					onPick={choose}
					onClose={() => setDevice(undefined)}
					frame="inline"
				/>
			</>
		);
	if (!info)
		return (
			<div className={css.center}>
				<div className={css.bar}>
					<h1>新建项目</h1>
					<Button hierarchy="tertiary" disabled={checking} onClick={back}>
						取消
					</Button>
				</div>
				<Text>先选择一个上级目录，新项目会创建在该目录下面的 PXX-项目名称 文件夹中。</Text>
				{problem && (
					<div role="alert" className={css.notice}>
						{problem}
					</div>
				)}
				{deviceAction.error && <Text>{deviceAction.error}</Text>}
				{checking && <Text>正在检查目录…</Text>}
				<div className={css.bar}>
					<span />
					<Button
						hierarchy="primary"
						disabled={!ws || !Picker || !!checking}
						pending={deviceAction.pending}
						onClick={async () => {
							setProblem("");
							const res = await deviceAction.run((ctx) => held.plain.device({}, ctx));
							if (res.kind === "done") setDevice(res.value);
							else if (res.kind === "failed") setProblem(res.error);
						}}
					>
						选择目录
					</Button>
				</div>
			</div>
		);
	const nested = info.git === "nested";
	const target = `${info.parent}/${id.trim().toUpperCase() || "PXX"}-${name.trim() || "项目名称"}`;
	return (
		<div className={css.center}>
			<div className={css.bar}>
				<h1>新建项目</h1>
				<div className={css.centerActions}>
					<Button
						hierarchy="tertiary"
						disabled={action.pending}
						onClick={() => {
							setProblem("");
							setInfo(undefined);
						}}
					>
						重选目录
					</Button>
					<Button hierarchy="tertiary" disabled={action.pending} onClick={back}>
						取消
					</Button>
				</div>
			</div>
			<div className={css.location}>{info.parent}</div>
			<Text>新项目会创建在所选目录下面的新文件夹中，项目编号同时用作文件夹前缀和文档标题。</Text>
			<form className={css.form} onSubmit={submit}>
				<div className={css.block}>
					<label className={css.field} htmlFor="projects-new-id">
						<span>项目编号</span>
						<Input
							id="projects-new-id"
							aria-label="项目编号"
							placeholder="例如 P01"
							required
							maxLength={3}
							value={id}
							disabled={action.pending}
							onChange={(e) => setId(e.currentTarget.value.toUpperCase())}
						/>
					</label>
					<label className={css.field} htmlFor="projects-new-name">
						<span>项目名称</span>
						<Input
							id="projects-new-name"
							aria-label="项目名称"
							placeholder="例如 订单管理系统"
							required
							maxLength={80}
							value={name}
							disabled={action.pending}
							onChange={(e) => setName(e.currentTarget.value)}
						/>
					</label>
					<label className={css.check} htmlFor="projects-new-git">
						<Checkbox.Root
							id="projects-new-git"
							checked={git && !nested}
							disabled={action.pending || nested}
							onCheckedChange={(on: boolean) => setGit(on)}
						>
							<Checkbox.Indicator />
						</Checkbox.Root>
						<span>
							{nested ? "上级目录位于 Git 仓库内，不能为新项目单独创建仓库" : "创建本地 Git 仓库并提交初始版本"}
						</span>
					</label>
					<Text>
						{nested
							? "只创建模板文件，稍后可在已有仓库中提交。"
							: "Git 操作会使用本机配置的用户名、邮箱和提交钩子；取消勾选则只创建文件。"}
					</Text>
					<Text>
						将创建{" "}
						<strong>
							{id.trim().toUpperCase() || "PXX"}-{name.trim() || "项目名称"}
						</strong>
						：Requirements.md（含固定维护说明）、.gitignore、客户资料索引、原型和开发文档，以及 S01–S03 阶段目录。
					</Text>
					<div className={css.location}>{target}</div>
				</div>
				{(problem || action.error) && (
					<div role="alert" className={css.notice}>
						{problem || action.error}
					</div>
				)}
				<div className={css.bar}>
					<span />
					<Button
						type="submit"
						hierarchy="primary"
						pending={action.pending}
						disabled={action.pending || !id.trim() || !name.trim()}
					>
						创建项目
					</Button>
				</div>
			</form>
		</div>
	);
}
type Group = { root: string; names: string[]; workspace: WorkspaceId };
function useGroups(held: Access, encoded: string) {
	const { overlap } = useAction(held.plain);
	const [state, set] = useState<{ key: string; groups: Group[]; skipped: number }>();
	useEffect(() => {
		let live = true;
		async function load() {
			const rows = JSON.parse(encoded) as [WorkspaceId, string][];
			const grouped = new Map<string, Group>();
			let skipped = 0;
			for (let i = 0; i < rows.length; i += 4) {
				if (!live) return;
				const chunk = rows.slice(i, i + 4);
				const results = await Promise.all(
					chunk.map(([workspace]) => overlap((ctx) => held.plain.locate({ workspace }, ctx))),
				);
				for (const [j, result] of results.entries()) {
					const [workspace, name] = chunk[j];
					const root = result.kind === "done" ? result.value.roots[0] : undefined;
					if (!root) {
						skipped++;
						continue;
					}
					const group = grouped.get(root) ?? { root, names: [], workspace };
					group.names.push(name);
					grouped.set(root, group);
				}
			}
			if (live) set({ key: encoded, groups: [...grouped.values()], skipped });
		}
		void load();
		return () => {
			live = false;
		};
	}, [encoded, overlap, held]);
	return state?.key === encoded ? state : undefined;
}
function Center({
	held,
	select,
	folders,
	saved,
	remove,
	created,
}: {
	held: Access;
	select: (s: string) => Promise<string>;
	folders: string[];
	saved: readonly string[];
	remove: (path: string) => void;
	created: (path: string) => void;
}) {
	const [mode, setMode] = useState<"list" | "add" | "new">("list");
	const [q, setQ] = useState("");
	const [problem, setProblem] = useState("");
	const [opening, setOpening] = useState("");
	const open = async (path: string) => {
		setProblem("");
		setOpening(path);
		const message = await select(path);
		setOpening("");
		if (message) setProblem(message);
	};
	if (mode === "add")
		return (
			<AddProject
				held={held}
				folders={folders}
				select={select}
				saved={saved}
				back={() => {
					setProblem("");
					setMode("list");
				}}
			/>
		);
	if (mode === "new")
		return (
			<NewProject
				held={held}
				back={() => {
					setProblem("");
					setMode("list");
				}}
				done={created}
			/>
		);
	const visible = saved.filter((root) => root.toLowerCase().includes(q.trim().toLowerCase()));
	return (
		<div className={css.center}>
			<div className={css.bar}>
				<h1>项目中心</h1>
				<div className={css.centerActions}>
					<Button hierarchy="primary" iconStart={<AddIcon />} onClick={() => setMode("new")}>
						新建项目
					</Button>
					<Button hierarchy="secondary" onClick={() => setMode("add")}>
						添加项目
					</Button>
				</div>
			</div>
			{problem && (
				<div role="alert" className={css.notice}>
					{problem}
				</div>
			)}
			{saved.length > 0 && (
				<Input
					aria-label="搜索项目"
					placeholder="搜索项目"
					value={q}
					onChange={(e) => setQ(e.currentTarget.value)}
				/>
			)}
			<h2>我的项目</h2>
			{visible.map((path) => {
				const name = path.split("/").at(-1);
				return (
					<div className={`${css.line} ${css.bar}`} key={path}>
						<Button hierarchy="tertiary" disabled={!!opening} onClick={() => void open(path)}>
							{name}
						</Button>
						<Popover.Root modal={false}>
							<Popover.Trigger
								render={<Button density="compact" hierarchy="tertiary" aria-label={`移除 ${name}`} />}
							>
								移除
							</Popover.Trigger>
							<Popover.Portal>
								<Popover.Positioner align="end" sideOffset={4}>
									<Popover.Popup className={css.popup}>
										<div className={css.block}>
											仅移除首页入口，不删除目录和 Git 仓库。
											<div className={css.bar}>
												<Popover.Close render={<Button hierarchy="tertiary" />}>取消</Popover.Close>
												<Button hierarchy="secondary" onClick={() => remove(path)}>
													确认移除
												</Button>
											</div>
										</div>
									</Popover.Popup>
								</Popover.Positioner>
							</Popover.Portal>
						</Popover.Root>
						<div className={css.location}>{path}</div>
					</div>
				);
			})}
			{!visible.length && <Text>{saved.length ? "没有匹配的项目" : "暂无项目，请新建项目或添加已有项目。"}</Text>}
		</div>
	);
}
function AddProject({
	held,
	select,
	folders,
	saved,
	back,
}: {
	held: Access;
	select: (s: string) => Promise<string>;
	folders: string[];
	saved: readonly string[];
	back: () => void;
}) {
	const action = useAction(held.plain);
	const [checking, setChecking] = useState("");
	const [problem, setProblem] = useState("");
	async function choose(path: string) {
		setDevice(undefined);
		setProblem("");
		setChecking(path);
		const message = await select(path);
		setChecking("");
		if (message) setProblem(message);
	}

	const global = useWorkspace(PI_WORKSPACE, ["info"]);
	const list = useSelection(directory, { workspace: PI_WORKSPACE });
	const links = useLinks();
	const grouped = useGroups(held, JSON.stringify(list.kind === "ready" ? list.rows.map((r) => [r.row, r.name]) : []));
	const more = useAction();
	const [device, setDevice] = useState<MachineId>();
	const [q, setQ] = useState("");
	const Picker = useComponent(FolderPicker);
	const ws = global.kind === "ready" ? global.held.data.info.workspace : undefined;
	if (device && Picker && ws)
		return (
			<>
				<Button hierarchy="tertiary" onClick={() => setDevice(undefined)}>
					返回添加项目
				</Button>
				<Picker
					workspace={ws}
					machine={device}
					onPick={choose}
					onClose={() => setDevice(undefined)}
					frame="inline"
				/>
			</>
		);
	const visible =
		grouped?.groups.filter((g) => [g.root, ...g.names].join(" ").toLowerCase().includes(q.trim().toLowerCase())) ??
		[];
	return (
		<div className={css.center}>
			<div className={css.bar}>
				<Button hierarchy="tertiary" onClick={back}>
					返回项目中心
				</Button>
				<Button
					hierarchy="secondary"
					disabled={!ws || !Picker || !!checking}
					pending={action.pending}
					onClick={async () => {
						const r = await action.run((ctx) => held.plain.device({}, ctx));
						if (r.kind === "done") setDevice(r.value);
					}}
				>
					打开目录
				</Button>
			</div>

			{action.error && <Text>{action.error}</Text>}
			{problem && (
				<div role="alert" className={css.notice}>
					{problem}
				</div>
			)}
			{checking && <Text>正在检查需求清单…</Text>}
			{folders.map((f) => (
				<Button key={f} hierarchy="tertiary" disabled={!!checking} onClick={() => void choose(f)}>
					{f}
				</Button>
			))}
			<Input
				aria-label="搜索项目"
				value={q}
				onChange={(e) => setQ(e.currentTarget.value)}
				placeholder="搜索 Coding 项目"
			/>
			{list.kind === "ready" ? (
				<>
					{visible.map((r) => (
						<div key={r.root} className={`${css.line} ${css.bar}`}>
							<Button hierarchy="tertiary" disabled={!!checking} onClick={() => void choose(r.root)}>
								{r.names.join(" · ")}
								{saved.includes(r.root) ? " · 已添加" : ""}
							</Button>
							<ButtonLink
								hierarchy="tertiary"
								href={links.href(
									{ kind: "workspace", workspace: r.workspace },
									{ kind: "app", app: CodingApp },
								)}
							>
								Coding
							</ButtonLink>
							<div className={css.location}>{r.root}</div>
						</div>
					))}
					{!grouped ? <Text>读取中…</Text> : !visible.length && <Text>没有匹配的本机项目</Text>}
					{!!grouped?.skipped && <Text>未列出 {grouped.skipped} 个非本机或无法定位的项目。</Text>}
					{list.moreAfter && (
						<Button
							hierarchy="secondary"
							pending={more.pending}
							onClick={() => more.run((ctx) => list.more(ctx))}
						>
							更多项目
						</Button>
					)}
				</>
			) : (
				<Text>{list.kind === "failed" ? list.error : list.kind === "loading" ? "读取中…" : "无法列出项目"}</Text>
			)}
		</div>
	);
}
