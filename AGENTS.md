# For coding agents

This is the source of Exhibit, a programming language for interactive explanations. If you want to write
programs in Exhibit, read https://exhibitlang.com/llms.txt instead.

- Read CONTRIBUTING.md before changing anything, and DESIGN.md before changing the language.
- Build with `npm run build`, then run `npm test`. The browser tests open the build in `dist/`.
- To see what a program looks like, run `node dist/exhibit.mjs draw FILE OUT.png --at 0,2,4,6` and look at the
  picture.
- Don't edit `dist/`, which is generated, or the programs in `programs/agents/`, which are kept as their author
  saved them.
- Never call a claim proved unless it is. `tests/prove.test.mjs` has the false claims that the prover must reject.
- For documentation and error messages, see "Documentation and messages" in CONTRIBUTING.md.
- SOURCE.md describes how the website is deployed. Only the owner does that.
