import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, opendir, realpath, rename, rm, rmdir, stat, unlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";
import { appendMaintenance, projectDocument } from "./guide.ts";
import { parseTable, patchTable, type Row } from "./model.ts";
import { TEMPLATE_FILES } from "./template.ts";

export type Snapshot = { requirements: string; files: string[]; warnings: string[] };
export type Commit = { hash: string; parents: string[]; date: string; subject: string; tags: string[] };
const ignored = new Set(["node_modules", "dist", "build", "target", "vendor", "coverage", "__pycache__"]);
const limit = 512 * 1024;
const maxFiles = 1200;
const exec = promisify(execFile);
const hash = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const stage = /^S0[123]_[^/]+$/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: Do not allow control bytes in managed file paths.
const safe = (part: string) => !!part && !part.startsWith(".") && !ignored.has(part) && !/[\\\x00-\x1f]/.test(part);

/** A front-end or API project nested inside one of the three managed folders. */
export function projectRoot(path: string) {
	let dir = resolve(path);
	while (dirname(dir) !== dir) {
		if (stage.test(basename(dir))) return dirname(dir);
		dir = dirname(dir);
	}
	return resolve(path);
}
async function rootOf(path: string) {
	if (!isAbsolute(path)) throw Error("请选择本机项目的绝对路径");
	const root = await realpath(path);
	if (root === dirname(root) || !(await stat(root)).isDirectory()) throw Error("请选择项目目录");
	return root;
}
async function textFile(root: string, path: string) {
	const file = join(root, path);
	if ((await realpath(file)) !== file) throw Error("不读取符号链接");
	const f = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
	try {
		const info = await f.stat();
		if (!info.isFile() || info.size > limit) throw Error("仅支持 512 KiB 以内的文本文件");
		const buf = Buffer.alloc(limit + 1);
		let size = 0;
		while (size <= limit) {
			const read = await f.read(buf, size, buf.length - size, null);
			if (!read.bytesRead) break;
			size += read.bytesRead;
		}
		if (size > limit) throw Error("文件过大");
		return buf.toString("utf8", 0, size);
	} finally {
		await f.close();
	}
}
// Avoid a shell, optional index updates, network lazy fetches and user Git overrides.
async function git(cwd: string, args: string[], maxBuffer = 2 * 1024 * 1024, committing = false) {
	const { stdout } = await exec(
		"git",
		[
			"--no-pager",
			"--no-optional-locks",
			"--no-replace-objects",
			"-c",
			"core.fsmonitor=false",
			...(committing ? [] : ["-c", "core.hooksPath=/dev/null"]),
			...args,
		],
		{
			cwd,
			timeout: committing ? 30000 : 8000,
			maxBuffer,
			encoding: "utf8",
			env: {
				PATH: process.env.PATH,
				LC_ALL: "C",
				...(committing
					? { HOME: process.env.HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME }
					: { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" }),
				GIT_TERMINAL_PROMPT: "0",
				GIT_NO_LAZY_FETCH: "1",
				GIT_ALLOW_PROTOCOL: "",
			},
		},
	);
	return stdout;
}
export async function readHistory(path: string): Promise<Commit[]> {
	const root = await rootOf(path);
	try {
		if ((await git(root, ["rev-parse", "--show-toplevel"])).trimEnd() !== root) return [];
		await git(root, ["rev-parse", "--verify", "HEAD"]);
	} catch {
		return [];
	}
	const log = await git(root, [
		"log",
		"--topo-order",
		"-200",
		"-z",
		"--format=%H%x00%P%x00%cs%x00%s%x00%D",
		"--decorate=short",
		"HEAD",
		"--",
	]);
	const parts = log.split("\0"),
		result: Commit[] = [];
	for (let i = 0; i + 4 < parts.length; i += 5) {
		const [id, parents, date, subject, labels] = parts.slice(i, i + 5);
		if (!hash.test(id)) throw Error("提交格式无法识别");
		result.push({
			hash: id,
			parents: parents.split(" ").filter(Boolean),
			date,
			subject: subject.slice(0, 240),
			tags: labels
				.split(", ")
				.filter((x) => /^tag: REV-\d{3}$/.test(x))
				.map((x) => x.slice(5)),
		});
	}
	return result;
}
async function verify(root: string, rev: string) {
	if (!hash.test(rev)) throw Error("无效提交");
	await git(root, ["merge-base", "--is-ancestor", rev, "HEAD"]);
}
async function blob(root: string, rev: string, file: string) {
	return git(root, ["cat-file", "blob", `${rev}:./${file}`], limit);
}
function allowed(path: string) {
	const parts = path.split("/");
	return parts.length >= 2 && stage.test(parts[0]) && parts.every(safe);
}
export async function readFileText(path: string, file: string, rev?: string) {
	if (!allowed(file) || !/\.(md|markdown|txt)$/i.test(file)) throw Error("只允许阶段目录内的 Markdown 或文本");
	const root = await rootOf(path);
	if (!rev) return textFile(root, file);
	await verify(root, rev);
	return blob(root, rev, file);
}
export async function readSnapshot(path: string, rev?: string): Promise<Snapshot> {
	const root = await rootOf(path);
	const files: string[] = [],
		warnings: string[] = [];
	const { text: requirements } = await readRequirements(root, rev);
	let visited = 0,
		cut = false;
	if (rev) {
		try {
			const tree = await git(root, ["ls-tree", "-r", "-z", "--name-only", rev, "--", "."]);
			for (const p of tree.split("\0")) {
				if (allowed(p)) {
					if (files.length >= maxFiles) {
						cut = true;
						break;
					}
					files.push(p);
				}
			}
		} catch {
			warnings.push("该提交的目录过大或无法读取。");
		}
	} else {
		async function walk(relative: string, depth: number) {
			const dir = join(root, relative);
			if ((await realpath(dir)) !== dir) return;
			for await (const e of await opendir(dir)) {
				if (++visited > 8000 || files.length >= maxFiles) {
					cut = true;
					break;
				}
				if (!safe(e.name) || (!depth && !stage.test(e.name))) continue;
				const p = relative ? `${relative}/${e.name}` : e.name;
				if (e.isDirectory()) {
					if (depth >= 10) {
						cut = true;
						continue;
					}
					try {
						await walk(p, depth + 1);
					} catch {
						if (warnings.length < 8) warnings.push(`无法读取 ${p}`);
					}
				} else if (depth && e.isFile()) files.push(p);
			}
		}
		await walk("", 0);
	}
	if (cut) warnings.push("目录达到浏览上限，仅列出部分文件。");
	return { requirements, files: files.sort((a, b) => a.localeCompare(b, "zh-CN", { numeric: true })), warnings };
}
const currentFile = "Requirements.md";
const legacyFile = "README.md";
// Only fall back for a missing name, never for a malformed, inaccessible or oversized Requirements.md.
export async function readRequirements(path: string, rev?: string) {
	const root = await rootOf(path);
	let legacy = false;
	if (rev) {
		await verify(root, rev);
		const entries = (await git(root, ["ls-tree", rev, "--", currentFile, legacyFile])).split("\n");
		const current = entries.find((line) => line.endsWith(`\t${currentFile}`));
		legacy = !current;
		const entry = current ?? entries.find((line) => line.endsWith(`\t${legacyFile}`));
		if (!entry) throw Error("该提交没有需求清单");
		if (!entry.startsWith("100")) throw Error("历史需求清单不是普通文件");
	} else {
		try {
			await lstat(join(root, currentFile));
		} catch (e) {
			if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
			legacy = true;
		}
	}
	if (!legacy) return { text: rev ? await blob(root, rev, currentFile) : await textFile(root, currentFile), legacy };
	const missing = rev ? "该提交没有需求清单" : "项目根目录未找到 Requirements.md";
	const text = await (rev ? blob(root, rev, legacyFile) : textFile(root, legacyFile)).catch(() => {
		throw Error(missing);
	});
	if (parseTable(text).errors.length) throw Error(missing);
	return { text, legacy };
}
export type ProjectSelection = {
	root: string;
	state: "ready" | "initialize" | "invalid";
	message: string;
	title: string;
	legacy: boolean;
	folder: string;
	git: "new" | "existing" | "nested";
};
async function gitPlace(root: string): Promise<ProjectSelection["git"]> {
	try {
		return (await git(root, ["rev-parse", "--show-toplevel"])).trimEnd() === root ? "existing" : "nested";
	} catch {
		return "new";
	}
}
export async function selectProject(path: string): Promise<ProjectSelection> {
	const root = projectRoot(await rootOf(path));
	const choice: ProjectSelection = {
		root,
		state: "initialize",
		message: "",
		title: "",
		legacy: false,
		folder: basename(root),
		git: await gitPlace(root),
	};
	let exists = true;
	try {
		await lstat(join(root, currentFile));
	} catch (e) {
		if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
		exists = false;
	}
	if (exists) {
		try {
			const { text, legacy } = await readRequirements(root);
			const parsed = parseTable(text);
			if (parsed.errors.length) return { ...choice, state: "invalid", message: parsed.errors.join("；") };
			return { ...choice, state: "ready", title: parsed.title, legacy };
		} catch (e) {
			return { ...choice, state: "invalid", message: e instanceof Error ? e.message : "无法读取需求清单" };
		}
	}
	try {
		const { text, legacy } = await readRequirements(root);
		const parsed = parseTable(text);
		if (!parsed.errors.length) return { ...choice, state: "ready", title: parsed.title, legacy };
	} catch {
		// No valid Requirements.md or legacy README table: this directory can be initialized.
	}
	try {
		if (/需求编号.*功能模块/.test(await textFile(root, legacyFile)))
			return {
				...choice,
				state: "invalid",
				message: "README.md 可能是旧需求清单但格式有误，请先修正原文或手动迁移。",
			};
	} catch {
		// A normal project description in README.md does not block initialization.
	}
	return choice;
}

function checkSubject(message: string) {
	const subject = message.trim();
	if (!subject || subject.length > 500 || /[\0\r\n]/.test(subject))
		throw Error("请填写一行 Git 提交说明（最多 500 字）");
	return subject;
}
function reasonOf(e: unknown) {
	return (e as { stderr?: string }).stderr?.trim().slice(0, 240) || "";
}
async function commitNewRepo(root: string) {
	try {
		await git(root, ["var", "GIT_AUTHOR_IDENT"], 1024 * 1024, true);
	} catch {
		throw Error("请先配置本机 Git 的 user.name 和 user.email，或取消 Git 选项只创建文件");
	}
}
/** Explicit owner action: add only missing scaffold files and never overwrite an existing entry. */
export async function initializeProject(path: string, id: string, name: string, createGit: boolean) {
	const root = projectRoot(await rootOf(path));
	const key = id.trim();
	const title = name.trim();
	if (!/^PRJ-(?!000)\d{3}$/.test(key)) throw Error("项目编号格式应为 PRJ-001 至 PRJ-999");
	if (!title || title.length > 80 || /[\0\r\n]/.test(title) || !title.isWellFormed())
		throw Error("请填写一行项目名称（最多 80 字）");
	if ((await selectProject(root)).state !== "initialize")
		throw Error("该目录已有需求清单，不能重复初始化；请直接打开或修正原清单");
	if (saving.has(root)) throw Error("该项目正在保存，请稍后重试");
	saving.add(root);
	try {
		const place = await gitPlace(root);
		let oldHead: string | null = null;
		if (createGit) {
			if (place === "nested") throw Error("该目录位于其他 Git 仓库内，不能单独初始化仓库；请取消 Git 选项");
			if (place === "existing") {
				try {
					await git(root, ["symbolic-ref", "--quiet", "HEAD"]);
				} catch {
					throw Error("当前 Git 不在本地分支上，不能自动提交；请切回分支或取消 Git 选项");
				}
				try {
					oldHead = (await git(root, ["rev-parse", "--verify", "HEAD"])).trim();
				} catch {
					oldHead = null;
				}
			}
		}
		const texts: Record<string, string> = { ...TEMPLATE_FILES, [currentFile]: projectDocument(key, title) };
		const createdDirs: string[] = [];
		const createdFiles: { rel: string; text: string }[] = [];
		const skipped: string[] = [];
		const seen = new Set<string>();
		for (const [rel, text] of Object.entries(texts)) {
			let cur = root;
			for (const part of dirname(rel)
				.split("/")
				.filter((x) => x !== ".")) {
				cur = join(cur, part);
				if (seen.has(cur)) continue;
				seen.add(cur);
				let info: Awaited<ReturnType<typeof lstat>> | undefined;
				try {
					info = await lstat(cur);
				} catch (e) {
					if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
				}
				if (!info) {
					createdDirs.push(cur);
					continue;
				}
				if (!info.isDirectory() || info.isSymbolicLink())
					throw Error(`已有同名文件或链接 ${rel} 的上级路径，无法创建目录；未做修改`);
			}
			const file = join(root, rel);
			let info: Awaited<ReturnType<typeof lstat>> | undefined;
			try {
				info = await lstat(file);
			} catch (e) {
				if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
			}
			if (info) {
				if (rel === currentFile) throw Error("Requirements.md 已存在，不能覆盖");
				if (!info.isFile() || info.isSymbolicLink()) throw Error(`已有同名文件或目录：${rel}；未做修改`);
				skipped.push(rel);
				continue;
			}
			createdFiles.push({ rel, text });
		}
		let repoCreated = false;
		let staged = false;
		const rollback = async () => {
			if (createGit) {
				if (repoCreated) await rm(join(root, ".git"), { recursive: true, force: true }).catch(() => {});
				else if (staged) {
					const paths = createdFiles.map((f) => f.rel);
					try {
						if (oldHead) await git(root, ["reset", "-q", oldHead, "--", ...paths], 2 * 1024 * 1024, true);
						else
							await git(
								root,
								["rm", "--cached", "-q", "--ignore-unmatch", "--", ...paths],
								2 * 1024 * 1024,
								true,
							);
					} catch {
						// Keep cleanup best-effort; files and directories below are still removed.
					}
				}
			}
			for (const file of createdFiles) await unlink(join(root, file.rel)).catch(() => {});
			for (const dir of [...createdDirs].sort((a, b) => b.length - a.length)) await rmdir(dir).catch(() => {});
		};
		try {
			for (const dir of createdDirs) await mkdir(dir);
			for (const file of createdFiles) {
				const f = await open(join(root, file.rel), "wx", 0o644);
				try {
					await f.writeFile(file.text);
					await f.sync();
				} finally {
					await f.close();
				}
			}
			if (!createGit) return { root, commit: "", skipped };
			if (place === "new") {
				await git(root, ["init", "-q", "--initial-branch=main"]);
				repoCreated = true;
			}
			await commitNewRepo(root);
			const paths = createdFiles.map((f) => f.rel);
			await git(root, ["add", "--", ...paths], 2 * 1024 * 1024, true);
			staged = true;
			try {
				await git(
					root,
					["commit", "--only", "-m", `初始化 ${key} 项目模板`, "--", ...paths],
					2 * 1024 * 1024,
					true,
				);
			} catch (e) {
				let now: string | null = null;
				try {
					now = (await git(root, ["rev-parse", "--verify", "HEAD"])).trim();
				} catch {
					// No commit was written; clean up below.
				}
				if (now && now !== oldHead) return { root, commit: now, skipped };
				throw e;
			}
			const head = (await git(root, ["rev-parse", "--verify", "HEAD"])).trim();
			return { root, commit: head, skipped };
		} catch (e) {
			await rollback();
			const reason = reasonOf(e);
			const message = e instanceof Error ? e.message : "";
			if (
				message.startsWith("请先配置本机 Git") ||
				message.startsWith("该目录位于") ||
				message.startsWith("当前 Git")
			)
				throw e;
			throw Error(`初始化失败，未保留本次创建的文件。${reason || message || "请检查目录权限和 Git 状态"}`);
		}
	} finally {
		saving.delete(root);
	}
}

/** Match only complete IDs and explicit links. No hidden persistent index. */
export async function relatedFiles(path: string, rev: string | undefined, ids: string[]) {
	if (!ids.length || ids.some((id) => !/^[A-Z]{3}-\d{3}$/.test(id))) throw Error("业务编号格式错误");
	const root = await rootOf(path);
	const { files } = await readSnapshot(root, rev);
	const matches = new RegExp(`(?<![A-Za-z0-9])(?:${ids.join("|")})(?![A-Za-z0-9])`);
	const related = new Set(files.filter((p) => matches.test(p)));
	const candidates = files.filter((p) => /\.(md|txt|markdown)$/i.test(p) && !related.has(p));
	const max = rev ? 60 : 150;
	let skipped = Math.max(0, candidates.length - max);
	for (let start = 0; start < Math.min(max, candidates.length); start += 5) {
		await Promise.all(
			candidates.slice(start, start + 5).map(async (file) => {
				try {
					const text = rev ? await blob(root, rev, file) : await textFile(root, file);
					if (matches.test(text)) related.add(file);
				} catch {
					skipped++;
				}
			}),
		);
	}
	return { files: files.filter((p) => related.has(p)), skipped };
}

const saving = new Set<string>();
async function tip(root: string) {
	try {
		if ((await git(root, ["rev-parse", "--show-toplevel"])).trimEnd() !== root) throw Error();
		const branch = (await git(root, ["symbolic-ref", "--quiet", "HEAD"])).trimEnd();
		const head = (await git(root, ["rev-parse", "--verify", "HEAD"])).trim();
		if (!hash.test(head) || !branch.startsWith("refs/heads/")) throw Error();
		return { head, branch };
	} catch {
		throw Error("请在项目根目录初始化 Git、切换到本地分支并先提交 Requirements.md");
	}
}
async function inspect(root: string, expected?: string) {
	const { head, branch } = await tip(root);
	const base = `${branch}:${head}`;
	if (expected !== undefined && expected !== base) throw Error("Git 分支或最新提交已变化，请刷新后再编辑");
	const file = join(root, currentFile);
	const info = await lstat(file);
	if (!info.isFile() || info.nlink !== 1) throw Error("只能编辑普通 Requirements.md 文件");
	const tree = await git(root, ["ls-tree", head, "--", currentFile]);
	const match = /^(100(?:644|755)) blob ([0-9a-f]+)\tRequirements\.md\n$/.exec(tree);
	if (!match) throw Error("请先在 Git 中提交 Requirements.md");
	const index = await git(root, ["ls-files", "-v", "--stage", "--", currentFile]);
	const text = await textFile(root, currentFile);
	if (
		index !== `H ${match[1]} ${match[2]} 0\tRequirements.md\n` ||
		text !== (await blob(root, head, currentFile)) ||
		text.includes("\uFFFD") ||
		text.includes("\0") ||
		Boolean(info.mode & 0o111) !== (match[1] === "100755")
	)
		throw Error("Requirements.md 有未提交的修改或文件格式不受支持，请先检查工作区和暂存区");
	if (parseTable(text).errors.length) throw Error("请先修正 Requirements.md 需求清单格式");
	return { base, text, mode: info.mode & 0o777, file };
}
export async function beginEdit(path: string) {
	const { base, text } = await inspect(await rootOf(path));
	return { base, text };
}
async function replaceRequirements(
	root: string,
	state: Awaited<ReturnType<typeof inspect>>,
	before: string,
	after: string,
) {
	const tmp = join(root, `.projects-${randomUUID()}.tmp`);
	const f = await open(tmp, "wx", 0o600);
	try {
		try {
			await f.writeFile(after);
			await f.chmod(state.mode);
			await f.sync();
		} finally {
			await f.close();
		}
		if ((await textFile(root, currentFile)) !== before) throw Error("Requirements.md 已变化，未覆盖外部修改");
		await rename(tmp, state.file);
	} finally {
		await unlink(tmp).catch(() => {});
	}
}
async function writeAndCommit(root: string, state: Awaited<ReturnType<typeof inspect>>, next: string, subject: string) {
	if (Buffer.byteLength(next) > limit) throw Error("修改后 Requirements.md 超过 512 KiB");
	await replaceRequirements(root, state, state.text, next);
	try {
		// --only builds a path-limited commit and keeps other staged paths intact.
		// Respect normal identity, signing and commit hooks in this trusted local project.
		const current = await tip(root);
		if (`${current.branch}:${current.head}` !== state.base || (await textFile(root, currentFile)) !== next)
			throw Error("文件或分支已改变");
		await git(root, ["commit", "--only", "-m", subject, "--", currentFile], 2 * 1024 * 1024, true);
	} catch (e) {
		// Don't reset the index or undo a concurrent writer (including a hook or a completed commit).
		try {
			const now = await tip(root);
			if (`${now.branch}:${now.head}` !== state.base) throw Error();
			await replaceRequirements(root, state, next, state.text);
		} catch {
			throw Error("提交结果不确定，文件或分支已变化，请先检查 Git 历史和工作区");
		}
		const reason = reasonOf(e);
		throw Error(`Git 提交失败，修改仍在编辑器内。${reason || "请检查 Git 身份、暂存区和仓库状态"}`);
	}
	const saved = await tip(root);
	if (
		`${saved.branch}:${saved.head}` === state.base ||
		!state.base.startsWith(`${saved.branch}:`) ||
		(await blob(root, saved.head, currentFile)) !== next
	)
		throw Error("Git 已执行，但最新提交与编辑内容不一致，请先核对历史和工作区");
	return saved.head;
}
export async function saveEdit(path: string, base: string, edits: readonly Row[], message: string) {
	const subject = checkSubject(message);
	const root = await rootOf(path);
	if (saving.has(root)) throw Error("该项目正在保存，请稍后重试");
	saving.add(root);
	try {
		const state = await inspect(root, base);
		return await writeAndCommit(root, state, patchTable(state.text, edits), subject);
	} finally {
		saving.delete(root);
	}
}
export async function addMaintenanceGuide(path: string, message: string) {
	const subject = checkSubject(message);
	const root = await rootOf(path);
	if (saving.has(root)) throw Error("该项目正在保存，请稍后重试");
	saving.add(root);
	try {
		const state = await inspect(root);
		const next = appendMaintenance(state.text);
		if (parseTable(next).errors.length || next.length > limit) throw Error("无法无损追加维护说明，请检查原文");
		return await writeAndCommit(root, state, next, subject);
	} finally {
		saving.delete(root);
	}
}
