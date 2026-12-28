/** The pages in the menu, in order. A page is listed here once it exists. */
export const PAGES = [{ path: "studio/", name: "Studio" }] as const;

/** The address of a page or file of this site. The site may live in a folder of its host. */
export function address(path: string): string {
  return `${import.meta.env.BASE_URL.replace(/\/$/, "")}/${path}`;
}
