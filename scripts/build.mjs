import { build } from "esbuild";
import { mkdirSync, readFileSync } from "node:fs";

mkdirSync("dist", { recursive: true });

await build({
  entryPoints: ["src/cli.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: "dist/botbridge.cjs",
  target: "node20",
  loader: { ".html": "text", ".css": "text" },
  plugins: [
    {
      // The window's script is served as it is, not run here.
      name: "window-script",
      setup(b) {
        b.onLoad({ filter: /[\\/]src[\\/]ui[\\/]app\.js$/ }, (args) => ({ contents: readFileSync(args.path, "utf8"), loader: "text" }));
      },
    },
  ],
  banner: { js: "#!/usr/bin/env node" },
  logLevel: "info",
});
