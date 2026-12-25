# Using copy-faithful (v1.0.4)

Notes for coding agents that add `copy-faithful` to an app. All options are in [llms-full.txt](./llms-full.txt).

1. Use `attachCopyFaithful` or `<CopyFaithful>` to improve `Ctrl/Cmd+C`. Use `copyTable` or `<CopyTableButton>` for a copy button. Use `copyTanStackTable` when TanStack Table paginates or virtualises the rows.
2. Call `copyTable` and `copyTanStackTable` directly in the click handler. Fetch data before the click: after a long `await` the browser refuses clipboard access. Handle the rejection.
3. Leave `formulaGuard` on `"escape"` when cells contain text from users or an API.
4. Fix a wrong cell in the markup with `data-copy-value`, `data-copy-ignore` or `data-copy-format="text"`. Body cells whose value is inside a `<button>` need `data-copy-value`.
5. Do not turn on `interceptSingleCell` unless asked. People expect to copy plain text from one cell.
6. Remove the listener: call `handle.detach()` or pass a `signal`. The React component and hook do this for you.
7. In React Server Components, import `copy-faithful/react` as usual. The module has `"use client"`. A file of yours that uses `useRef` or passes functions needs its own.
