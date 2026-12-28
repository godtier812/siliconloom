/**
 * Waits until all style sheets have arrived. Safari may run a page's script earlier than that. The
 * script would then find no colors and no sizes, and could not start.
 */
export async function styled(): Promise<void> {
  const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')];
  await Promise.all(
    links
      .filter((link) => link.sheet === null)
      .map(
        (link) =>
          new Promise<void>((resolve) => {
            for (const event of ["load", "error"]) {
              link.addEventListener(event, () => {
                resolve();
              });
            }
          }),
      ),
  );
}
