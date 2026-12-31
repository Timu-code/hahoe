/** What the side panel tells once after an update: from 0.8.0 on Hahoe reads English, which nobody would guess */

const before = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true }) < 0;

/** Whether an update from one version to another is the one that brought it */
export const bringsEnglish = (from: string, to: string) => before(from, '0.8.0') && !before(to, '0.8.0');
