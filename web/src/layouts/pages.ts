/** The pages in the menu, in order. A page is listed here once it exists. */
export const PAGES = [
  {
    path: "studio/",
    name: "Studio",
    about: "Build a 4-bit adder and replay every change.",
  },
  {
    path: "learn/what-a-chip-is/",
    name: "Learn",
    about: "Take a chip apart, then break it.",
  },
  {
    path: "algorithms/placement/",
    name: "Placement",
    about: "See how gates find their places.",
  },
  {
    path: "results/",
    name: "Results",
    about: "Let your device build 100 chips.",
  },
  {
    path: "about/",
    name: "About",
    about: "The road from code to a chip.",
  },
] as const;

/** The address of a page or file of this site. The site may live in a folder of its host. */
export function address(path: string): string {
  return `${import.meta.env.BASE_URL.replace(/\/$/, "")}/${path}`;
}

/** Where the code of this project lives. */
export const REPO = "https://github.com/godtier812/siliconloom";
