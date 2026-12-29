import type { Commit } from "./repository.ts";
// Apply the parent transitions to a set of lanes ordered from left to right.
export function timeline(commits: readonly Commit[]) {
	let active: string[] = [];
	return commits.map((commit) => {
		if (!active.includes(commit.hash)) active.push(commit.hash);
		const lane = active.indexOf(commit.hash),
			next = active.slice();
		next.splice(lane, 1, ...commit.parents.filter((id) => !active.includes(id)));
		const edges = active.flatMap((id, i) =>
			(id === commit.hash ? commit.parents : [id]).map((p) => ({ from: i, to: next.indexOf(p) })),
		);
		const width = Math.max(active.length, next.length);
		active = next;
		return { commit, lane, edges, width };
	});
}
