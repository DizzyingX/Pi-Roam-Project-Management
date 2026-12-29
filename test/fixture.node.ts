import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
export async function samplePath() {
	return resolve("sample");
}

export async function editablePath() {
	return resolve("editable");
}

export async function emptyProjectPath() {
	return mkdtemp(join(tmpdir(), "projects-ui-init-"));
}

export async function readProjectFile(folder: string, name: string) {
	return readFile(join(folder, name), "utf8");
}

export async function removeProjectFolder(folder: string) {
	await rm(folder, { force: true, recursive: true });
}
