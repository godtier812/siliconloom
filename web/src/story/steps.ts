/**
 * Follows which step of a story is on the screen while somebody scrolls. The picture and the texts keep their
 * places. Only empty marks scroll by, one for each step, and they say which step it is.
 */

/** A step begins once its mark has passed this part of the window, from the top. */
const LINE = 0.55;

/** Which step has begun, from the upper edges of all marks. Before the first one, it is the first. */
export function stepAt(tops: readonly number[], height: number): number {
  return Math.max(
    0,
    tops.findLastIndex((top) => top < LINE * height),
  );
}

/**
 * Calls `enter` with the name of every step that begins, also for the first one right away.
 *
 * The names are the IDs of the marks. A part of the page with the attribute data-for belongs to the steps that it
 * names, and only then has the class "on". Somebody who uses the Tab key can also reach a part that does not
 * show yet. Then the page goes to the first step of that part.
 */
export function followSteps(story: HTMLElement, enter: (name: string) => void): void {
  const marks = [...story.querySelectorAll<HTMLElement>(".marks > *")];
  const links = [...story.querySelectorAll<HTMLAnchorElement>(".dots a")];
  const parts = [...story.querySelectorAll<HTMLElement>("[data-for]")].map((part) => ({
    part,
    names: part.dataset["for"]!.split(" "),
  }));
  let current = "";
  const look = () => {
    const tops = marks.map((mark) => mark.getBoundingClientRect().top);
    const { id } = marks[stepAt(tops, innerHeight)];
    if (id === current) return;
    current = id;
    story.dataset["step"] = id;
    for (const { part, names } of parts) part.classList.toggle("on", names.includes(id));
    for (const link of links) {
      if (link.hash === `#${id}`) link.setAttribute("aria-current", "step");
      else link.removeAttribute("aria-current");
    }
    enter(id);
  };
  for (const { part, names } of parts) {
    part.addEventListener("focusin", () => {
      if (names.includes(current)) return;
      marks.find(({ id }) => id === names[0])!.scrollIntoView({ behavior: "instant" });
      look();
    });
  }
  comeBack();
  addEventListener("scroll", look, { passive: true });
  addEventListener("resize", look);
  look();
}

/**
 * Goes to the step that the address names, or back to where somebody was before a reload or a visit to another
 * page. The browser cannot do that by itself, because the page is much shorter until its script has started. So
 * the tab remembers the place. It forgets it when it is closed.
 */
function comeBack(): void {
  const key = `place on ${location.pathname}`;
  const visits = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  const kind = visits.at(0)?.type;
  const isReturn = kind === "reload" || kind === "back_forward";
  const memory = memoryOfTab();
  const place = isReturn ? memory?.getItem(key) : undefined;
  if (typeof place === "string") scrollTo({ top: Number(place), behavior: "instant" });
  else if (location.hash !== "") {
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
  }
  addEventListener("pagehide", () => {
    memory?.setItem(key, String(scrollY));
  });
}
/** The storage of this tab. A visitor can forbid it, and then a browser throws an error. */
function memoryOfTab(): Storage | undefined {
  try {
    return sessionStorage;
  } catch {
    return undefined;
  }
}
