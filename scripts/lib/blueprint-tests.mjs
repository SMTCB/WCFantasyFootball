/** How the blueprint names a test: "file: start of the title", or just "file" for all of its tests. */
import { basename } from 'node:path';

export const testFile = (path) => basename(path).replace(/\.(test|spec)\.jsx?$/, '');

/** Works on titles in the code and on titles at run time, where ${name} has become a real value. */
export function names(ref, file, title) {
  const cut = ref.indexOf(': ');
  if (cut < 0) return ref === file;
  if (ref.slice(0, cut) !== file) return false;
  const start = ref.slice(cut + 2);
  return title.startsWith(start)
    || new RegExp(`^${start.split(/\$\{[^}]*\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}`).test(title);
}

/** The feature that looks after a test. The most exact entry in the features' "tests" lists wins. */
export function keeper(features, file, title) {
  return features.flatMap((f) => (f.tests ?? []).map((ref) => ({ id: f.id, ref })))
    .filter((c) => names(c.ref, file, title)).sort((a, b) => b.ref.length - a.ref.length)[0];
}
