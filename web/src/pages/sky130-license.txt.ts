/** The license of the SKY130 factory data, which the pages carry inside their scripts. */
import license from "../../../pdk/sky130/LICENSE?raw";

export const GET = (): Response => new Response(license);
