# Using it in an interview

[Docs](../README.md) › Guide

1. Send the candidate a link.
   - `https://ainlamyae.github.io/code/` opens the mode dial; Assessment then spins the wheel and picks a challenge.
   - `https://ainlamyae.github.io/code/?page=code-rules&challenge=621` (Task Scheduler) opens the rules of that challenge, skipping the dial and the wheel.
2. The candidate accepts the assessment guidelines. On **Begin** (or at once for a fixed challenge) the coding page opens in full screen; the rules and the wheel stay in a normal window.
3. The candidate writes the solution, uses Run on the samples, and Submit for the full test set.
4. The result panel shows the verdict and the number of passed tests. The editor keeps the code in the browser, so a refresh does not lose it.
5. The candidate presses **Finish** twice, then **Download report**, and sends you the file. Run its code again to confirm the result: a candidate could edit the file.

## Security and limitations

- **Solutions are not secret.** Assessment mode hides the solutions menu, but a candidate can open the same problem in practice, or read its challenge file.
- **Ask AI sends data to another company.** Choosing a site sends it the problem text and the code in the editor. Nothing is sent before that click.
- **Tests are not secret.** The tests are static files that the browser downloads, so anyone with dev tools can read them. "Hidden" only means not shown in the page. Keeping tests truly secret needs a backend that runs the code and returns only the verdict.
- **The report is not proof.** It is made in the candidate's browser, so it can be changed. A report that can be trusted needs a server.
- **Honor system.** The rules page, full-screen mode and the cheat count deter casual cheating. They cannot detect other tools, a second device or leaving full screen.
- **Public site.** Search engines can index the page and the challenge files. Do not put anything confidential in `data/challenges/`.
- **Sandbox.** Candidate code runs inside WebAssembly in a Web Worker, in the candidate's own browser. It has no access to your files or network through Python.
- **Performance.** Pyodide is about 10 MB on the first load, then cached. Python code runs slower than native Python.
- **Recursion.** Python's default recursion limit applies, so very deep recursive solutions fail with a runtime error.
