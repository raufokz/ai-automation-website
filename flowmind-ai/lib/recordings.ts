/** Shared limits for screen recordings, used by the browser and the server. */

/** Small enough for MariaDB's default packet size (1 MB on XAMPP). */
export const CHUNK_BYTES = 512 * 1024;
export const MAX_RECORDING_BYTES = 60 * 1024 * 1024;
export const MAX_WORKSPACE_BYTES = 200 * 1024 * 1024;
/** All workspaces together, so videos can never fill the hosting database. */
export const MAX_TOTAL_BYTES = 1024 * 1024 * 1024;
export const RECORDING_TYPES = ["video/webm", "video/mp4"];
