import { IconButton } from "@earendil-works/elanor-react";
import { ChevronLeftIcon, ChevronRightIcon } from "@earendil-works/pi-roam/v1/web";
import { type RefObject, useLayoutEffect, useState } from "react";
import css from "./projects.module.css";
export type ScrollTarget = RefObject<HTMLDivElement | null>;
/** Also usable on desktops with overlay scrollbars and no horizontal wheel. */
export function ScrollButtons({ grid }: { grid: ScrollTarget }) {
	const [left, setLeft] = useState(false),
		[right, setRight] = useState(false);
	useLayoutEffect(() => {
		const el = grid.current;
		if (!el) return;
		const update = () => {
			setLeft(el.scrollLeft > 1);
			setRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
		};
		const observer = new ResizeObserver(update);
		observer.observe(el);
		if (el.firstElementChild) observer.observe(el.firstElementChild);
		el.addEventListener("scroll", update);
		update();
		return () => {
			el.removeEventListener("scroll", update);
			observer.disconnect();
		};
	}, [grid]);
	function move(direction: number) {
		const el = grid.current;
		const cells = el?.querySelectorAll("th");
		if (!el || !cells?.length) return;
		const frozen = getComputedStyle(cells[0]).left !== "auto";
		const edge = frozen ? cells[0].getBoundingClientRect().right : el.getBoundingClientRect().left;
		const page = Math.max(60, el.clientWidth - (frozen ? cells[0].offsetWidth : 0) - 8);
		const offsets = Array.from(cells)
			.slice(frozen ? 1 : 0)
			.map((c) => (c.getBoundingClientRect().left - edge) * direction);
		const step = Math.max(0, ...offsets.filter((x) => x > 1 && x <= page));
		el.scrollBy({ left: direction * (step || page) });
	}
	return (
		<div className={css.actions}>
			<IconButton
				density="compact"
				hierarchy="tertiary"
				title="向左滚动"
				aria-label="向左滚动"
				disabled={!left}
				onClick={() => move(-1)}
			>
				<ChevronLeftIcon />
			</IconButton>
			<IconButton
				density="compact"
				hierarchy="tertiary"
				title="向右滚动"
				aria-label="向右滚动"
				disabled={!right}
				onClick={() => move(1)}
			>
				<ChevronRightIcon />
			</IconButton>
		</div>
	);
}
