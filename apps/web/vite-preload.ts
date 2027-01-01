import type { Plugin } from "vite";
import { FIRST_PICTURE } from "./src/features/landing/first-picture.ts";

/** The modules that the public page and all others start with. See src/app/app.tsx. */
const LANDING = "/src/app/landing-page.tsx";
const WORKSPACE = "/src/app/workspace.tsx";

/**
 * The properties of a `<link>` that asks for one file. `hreflang` limits it to pages in that language, and `next` is
 * asked for as soon as this one has arrived.
 */
type Wanted = Partial<
  Record<
    | "rel"
    | "href"
    | "as"
    | "type"
    | "media"
    | "crossOrigin"
    | "imageSrcset"
    | "imageSizes"
    | "fetchPriority"
    | "hreflang",
    string
  >
> & { next?: Wanted };

/**
 * Lets a page ask for its own files together with the main script. Otherwise the browser learns their names only after
 * it has run that script, which is a whole extra round trip before anyone sees the public page or can sign in.
 * The names exist only in a build, so the development server is not changed.
 */
export function preloadPages(): Plugin {
  return {
    name: "preload-pages",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, { bundle = {} }) {
        const files = Object.values(bundle);
        const chunks = files.filter((file) => file.type === "chunk");
        // `crossOrigin` as the build asks for them. Otherwise each would load twice.
        const codeOf = (module: string): Wanted[] => {
          const names = new Set<string>();
          const add = (chunk: (typeof chunks)[number] | undefined) => {
            if (!chunk || chunk.isEntry || names.has(chunk.fileName)) return;
            names.add(chunk.fileName);
            for (const style of chunk.viteMetadata?.importedCss ?? []) names.add(style);
            for (const name of chunk.imports) add(chunks.find(({ fileName }) => fileName === name));
          };
          add(chunks.find(({ facadeModuleId }) => facadeModuleId?.endsWith(module)));
          if (names.size === 0) throw new Error(`${module} is not a file of its own any more`);
          return [...names].map((name) => ({
            ...(name.endsWith(".css") ? { rel: "preload", as: "style" } : { rel: "modulepreload" }),
            crossOrigin: "",
            href: `/${name}`,
          }));
        };
        const asset = (name: string) => {
          const found = files.find((file) => file.type === "asset" && file.names.includes(name));
          if (!found) throw new Error(`The build has no ${name} any more`);
          return `/${found.fileName}`;
        };
        const font = (hreflang: string, name: string): Wanted => ({
          ...{ rel: "preload", as: "font", type: "font/woff2", crossOrigin: "" },
          href: asset(name),
          hreflang,
        });
        const picture = { rel: "preload", as: "image", fetchPriority: "high" };
        const main = chunks.find(({ isEntry }) => isEntry);
        if (!main) throw new Error("The build has no main script");

        const lists = {
          landingFiles: [
            {
              ...picture,
              media: `not all and ${FIRST_PICTURE.tall}`,
              imageSrcset: `${asset("queue-1500.webp")} 1500w, ${asset("queue-2200.webp")} 2200w`,
              imageSizes: FIRST_PICTURE.sizes,
            },
            // A phone may have a slow connection. There the picture waits for the main script, which shows the words.
            {
              ...{ rel: "modulepreload", crossOrigin: "", href: `/${main.fileName}` },
              next: { ...picture, media: FIRST_PICTURE.tall, href: asset("queue-phone.avif") },
            },
            font("en", "instrument-sans-latin-wdth-normal.woff2"),
            font("ar", "readex-pro-arabic-wght-normal.woff2"),
            ...codeOf(LANDING),
          ],
          workspaceFiles: codeOf(WORKSPACE),
        } satisfies Record<string, Wanted[]>;
        return Object.entries(lists).reduce((page, [name, list]) => {
          const empty = `var ${name} = [];`;
          if (!page.includes(empty)) throw new Error(`index.html has no "${empty}" any more`);
          return page.replace(empty, () => `var ${name} = ${JSON.stringify(list)};`);
        }, html);
      },
    },
  };
}
