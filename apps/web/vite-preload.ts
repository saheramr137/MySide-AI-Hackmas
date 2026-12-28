import type { Plugin } from "vite";

/** The module that every page but the public one starts with. See src/app/app.tsx. */
const WORKSPACE = "/src/app/workspace.tsx";

/**
 * Lets the page ask for the workspace's files together with the main script. Otherwise the browser learns their
 * names only after it has run that script, which is a whole extra round trip before anyone can sign in.
 * The names exist only in a build, so the development server is not changed.
 */
export function preloadWorkspace(): Plugin {
  return {
    name: "preload-workspace",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, { bundle = {} }) {
        const chunks = Object.values(bundle).filter((file) => file.type === "chunk");
        const files = new Set<string>();
        const add = (chunk: (typeof chunks)[number] | undefined) => {
          if (!chunk || chunk.isEntry || files.has(chunk.fileName)) return;
          files.add(chunk.fileName);
          for (const style of chunk.viteMetadata?.importedCss ?? []) files.add(style);
          for (const name of chunk.imports) add(chunks.find(({ fileName }) => fileName === name));
        };
        add(chunks.find(({ facadeModuleId }) => facadeModuleId?.endsWith(WORKSPACE)));
        if (files.size === 0) throw new Error(`${WORKSPACE} is not a file of its own any more`);
        const list = JSON.stringify([...files].map((name) => `/${name}`));
        return html.replace("var workspaceFiles = [];", `var workspaceFiles = ${list};`);
      },
    },
  };
}
