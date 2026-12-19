# Contributing a regression case

Start with an issue describing one deterministic, synthetic example. A useful report fits on a postcard: fixture name, offset, expected output, observed output, and runtime. Please do not include logs from a real service, customer data, links to private repos or credentials.

For a new fixture, add the smallest stream that demonstrates the behavior to `samples` in `docs/core.mjs`. An example with two events is often easier to debug than one with twenty. Define the expected result independently of the parser.

Add a regression test in `test/`. Show the failing cut and a control that keeps the intended output. Run `node --test` on Node 20+. For UI changes, run `node scripts/pack.mjs chunkward.html` with a fresh output path and check the result in a browser at both wide and narrow sizes.

In the pull request, explain how you constructed the example and how you verified the result. Please submit only work you can share under the [project license](LICENSE). An issue is welcome even if you do not plan to write code.
