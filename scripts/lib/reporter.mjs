/** Playwright and Vitest reporter: names the feature behind a failed test (what-broke.mjs). */
import { tell } from './what-broke.mjs';

export default class {
  onBegin(_config, suite) { this.suite = suite; } // Playwright

  onEnd() {
    // "unexpected" is the verdict after retries, so a test that passed in the end is not reported.
    tell((this.suite?.allTests() ?? []).filter((t) => t.outcome() === 'unexpected').map((t) => ({ path: t.location.file, title: t.title })));
  }

  printsToStdio() { return false; }

  onTestRunEnd(modules) { // Vitest
    tell(modules.flatMap((m) => [...m.children.allTests('failed')].map((t) => ({ path: m.moduleId, title: t.name }))));
  }
}
