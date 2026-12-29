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
type Choice = {
	root: string;
	state: string;
	message: string;
	title: string;
	legacy: boolean;
	folder: string;
	git: string;
};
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
		[manual, setManual] = useState<string[]>([]),
		[candidate, setCandidate] = useState<Choice>();
	const { overlap } = useAction(held.plain);
	const probe = useAction(held.plain);
	// Returns an error to the picker without leaving it. A missing table opens the explicit initializer.
	async function inspectAndOpen(path: string, remember: boolean): Promise<string> {
		const res = await probe.run((ctx) => held.plain.selectProject({ root: path }, ctx));
		if (res.kind === "failed") return res.error;
		if (res.kind !== "done") return "";
		const choice = res.value;
		if (choice.state === "initialize") {
			setCandidate(choice);
			return "";
		}
		if (choice.state === "invalid" && remember) return choice.message || "需求清单格式有误";
		if (remember) pin(choice.root);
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
				if (res.value.choice.state === "initialize") setCandidate(res.value.choice);
				else setRoot(res.value.root);
			} else if (res.value.roots.length > 1) setManual(res.value.roots);
		});
		return () => {
			live = false;
		};
	}, [lookup, held, overlap, session, workspace]);
	if (candidate)
		return (
			<Initializer
				held={held}
				choice={candidate}
				back={() => setCandidate(undefined)}
				done={(path) => {
					pin(path);
					setCandidate(undefined);
					setRoot(path);
				}}
			/>
		);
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
			select={(path) => inspectAndOpen(path, true)}
			folders={manual}
		/>
	);
}
function Initializer({
	held,
	choice,
	back,
	done,
}: {
	held: Access;
	choice: Choice;
	back: () => void;
	done: (path: string) => void;
}) {
	const [id, setId] = useState("");
	const [name, setName] = useState(choice.folder.slice(0, 80));
	const nested = choice.git === "nested";
	const [git, setGit] = useState(!nested);
	const action = useAction(held.plain);
	const pending = action.pending;
	async function submit(e: FormEvent) {
		e.preventDefault();
		if (pending || !id.trim() || !name.trim()) return;
		const res = await action.run((ctx) =>
			held.plain.initializeProject(
				{ root: choice.root, id: id.trim(), name: name.trim(), git: git && !nested },
				ctx,
			),
		);
		if (res.kind === "done") done(res.value.root);
	}
	return (
		<div className={css.center}>
			<div className={css.bar}>
				<h1>初始化项目</h1>
				<Button hierarchy="tertiary" disabled={pending} onClick={back}>
					取消
				</Button>
			</div>
			<div className={css.location}>{choice.root}</div>
			<Text>这个目录还没有需求清单。创建项目模板后，可直接录入需求并使用 Git 历史。</Text>
			<form className={css.form} onSubmit={submit}>
				<div className={css.block}>
					<label className={css.field} htmlFor="projects-init-id">
						<span>项目编号</span>
						<Input
							id="projects-init-id"
							aria-label="项目编号"
							placeholder="例如 PRJ-001"
							required
							maxLength={7}
							value={id}
							disabled={pending}
							onChange={(e) => setId(e.currentTarget.value)}
						/>
					</label>
					<label className={css.field} htmlFor="projects-init-name">
						<span>项目名称</span>
						<Input
							id="projects-init-name"
							aria-label="项目名称"
							required
							maxLength={80}
							value={name}
							disabled={pending}
							onChange={(e) => setName(e.currentTarget.value)}
						/>
					</label>
					<label className={css.check} htmlFor="projects-init-git">
						<Checkbox.Root
							id="projects-init-git"
							checked={git && !nested}
							disabled={pending || nested}
							onCheckedChange={(on: boolean) => setGit(on)}
						>
							<Checkbox.Indicator />
						</Checkbox.Root>
						<span>
							{nested
								? "此目录位于其他 Git 仓库内，不能单独初始化仓库"
								: choice.git === "existing"
									? "将新增的模板文件提交到当前 Git 仓库"
									: "创建本地 Git 仓库并提交初始版本"}
						</span>
					</label>
					<Text>
						{nested
							? "只创建模板文件，稍后可在已有仓库中提交。"
							: "Git 操作会使用本机配置的用户名、邮箱和提交钩子；取消勾选则只创建文件。"}
					</Text>
					<Text>
						将创建 Requirements.md（含固定维护说明）、.gitignore、客户资料索引、原型和开发文档，以及 S01–S03
						阶段目录。已有文件一律保留，不覆盖。
					</Text>
				</div>
				{action.error && (
					<div role="alert" className={css.notice}>
						{action.error}
					</div>
				)}
				<div className={css.bar}>
					<span />
					<Button
						type="submit"
						hierarchy="primary"
						pending={pending}
						disabled={pending || !id.trim() || !name.trim()}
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
}: {
	held: Access;
	select: (s: string) => Promise<string>;
	folders: string[];
	saved: readonly string[];
	remove: (path: string) => void;
}) {
	const [adding, setAdding] = useState(false);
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
	if (adding)
		return (
			<AddProject
				held={held}
				folders={folders}
				select={select}
				saved={saved}
				back={() => {
					setProblem("");
					setAdding(false);
				}}
			/>
		);
	const visible = saved.filter((root) => root.toLowerCase().includes(q.trim().toLowerCase()));
	return (
		<div className={css.center}>
			<div className={css.bar}>
				<h1>项目中心</h1>
				<Button hierarchy="secondary" iconStart={<AddIcon />} onClick={() => setAdding(true)}>
					添加项目
				</Button>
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
			{!visible.length && <Text>{saved.length ? "没有匹配的项目" : "暂无项目，请添加一个项目目录。"}</Text>}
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
