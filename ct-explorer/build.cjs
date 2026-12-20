const es = require("esbuild"),
  fs = require("fs");
const opts = {
  bundle: true,
  minify: true,
  target: "es2020",
  charset: "ascii",
  legalComments: "inline",
};
es.buildSync({ ...opts, entryPoints: ["worker.js"], outfile: "worker.txt" });
es.buildSync({
  ...opts,
  entryPoints: ["main.js"],
  outfile: "app.js",
  loader: { ".txt": "text" },
});
fs.writeFileSync(
  "index.html",
  fs
    .readFileSync("template.html", "utf8")
    .replace(
      '<script src="app.js"></script>',
      () =>
        "<script>" +
        fs.readFileSync("app.js", "utf8").replace(/<\/script/gi, "<\\/script") +
        "</script>",
    ),
);
