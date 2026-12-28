# workflows

`checks.yml` makes GitHub run every check and test on each push, on Ubuntu 24.04 with an x64 processor. On `main`, and only if all of them pass, its last job publishes the website: the very build that the browsers have tested. Everything else only reads the repo.
