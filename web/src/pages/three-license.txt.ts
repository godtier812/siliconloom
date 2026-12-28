/** The license of Three.js, straight from the installed package. The 3D view on the start page uses it. */
import license from "../../node_modules/three/LICENSE?raw";

export const GET = (): Response => new Response(license);
