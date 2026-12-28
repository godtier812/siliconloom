/** The pages in the menu, in order. A page is listed here once it exists. */
export const PAGES = [
  {
    path: "studio/",
    name: "Studio",
    about: "Build a 4-bit adder and replay every change, from the empty chip to the finished sum.",
  },
  {
    path: "learn/what-a-chip-is/",
    name: "Learn",
    about: "What a chip is, in five steps. Take one apart, watch it grow, and break it.",
  },
  {
    path: "algorithms/placement/",
    name: "Placement",
    about: "How the gates find their places: the idea, the math, the real code and its results.",
  },
  {
    path: "results/",
    name: "Results",
    about: "Every number measured so far, and what nobody has measured yet.",
  },
  {
    path: "limits/",
    name: "Limits",
    about: "What is real, what is simplified, and why these chips cannot be manufactured yet.",
  },
  {
    path: "about/",
    name: "About",
    about: "What this project is, and the work of others that it uses.",
  },
] as const;

/** The address of a page or file of this site. The site may live in a folder of its host. */
export function address(path: string): string {
  return `${import.meta.env.BASE_URL.replace(/\/$/, "")}/${path}`;
}

/** Where the code of this project lives. */
export const REPO = "https://github.com/godtier812/siliconloom";
