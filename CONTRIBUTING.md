# Contributing

Use the repository's issue tracker to report a reproducible problem or discuss a proposed change. Include the expected behavior, actual behavior and steps to reproduce it. Keep credentials and health records out of reports and sample data.

Start the development environment with `make dev`. Keep changes focused, follow the surrounding code style and include Django migrations when changing database models. Use English for code, comments and contribution descriptions.

Before submitting a contribution, rebuild Core with `make start`, or the pipeline and analytics stack with `make dev-full`, then check the affected behavior and service logs. Describe the behavior you checked and any configuration required to reproduce it.

Contributions accepted into this repository are published under the Apache License 2.0. Preserve applicable third-party license notices.

By opening a pull request or otherwise intentionally submitting a contribution to this repository, you accept the [SpeedyMesh Core Contributor License Agreement](CLA.md), Version 1.0. It also permits Speedykom GmbH to license your contribution under other licence terms.

Read [CLA.md](CLA.md) before contributing. Confirm acceptance of Version 1.0 and your right to submit the contribution, including employer permission where your employer holds rights, by ticking the confirmation line in the [pull request template](.github/PULL_REQUEST_TEMPLATE.md). Before merging, maintainers check that the pull request description carries the ticked Version 1.0 confirmation. The pull request check looks for the same line.
