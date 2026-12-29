# Security

Exhibit compiles programs to JavaScript and runs them in the page. The language has no way to reach the page, the
network or the file system, so it should be safe to open a program that somebody else wrote. If you find a program
that can run arbitrary JavaScript, or change the page around it, please report it.

Use "Report a vulnerability" under the Security tab of this repository instead of a public issue. Include the
program and what it does.

If a program uses all of the CPU or the GPU, that is a bug too, but you can report it as an ordinary issue.
