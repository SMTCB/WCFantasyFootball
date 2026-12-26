/** node --test reporter: names the feature behind a failed test (what-broke.mjs). */
import { tell } from './what-broke.mjs';

export default async function* reporter(source) {
  const failed = [];
  for await (const { type, data } of source) {
    // A failing test also fails the group and the file around it.
    if (type === 'test:fail' && data.file && data.details?.type !== 'suite' && data.name !== data.file) failed.push({ path: data.file, title: data.name });
  }
  tell(failed);
  yield '';
}
