# Digital Public Good evidence

This is an evidence map for review against the Digital Public Goods Standard, not a claim of recognition. It records software controls and remaining evidence gaps; operators remain responsible for their deployments.

## 1. Relevance to the Sustainable Development Goals

The software integrates health and other sector data, links products to contracts and controls sharing between organizations.

- SDG 3, target 3.d: integrating health information systems can support data availability for health-risk monitoring.
- SDG 17, targets 17.18 and 17.6: reusable data products, contracts and controlled exchange can support the availability of disaggregated data and knowledge sharing.

These are relevance statements, not measured outcomes. See [architecture](architecture.md), [standards and practices](standards-and-practices.md), [the user guide](user-guide.md) and the systems listed in the [README](../README.md).

## 2. Open licensing

The project uses the [Apache License 2.0](../LICENSE). [NOTICE](../NOTICE) identifies third-party notices. [CLA.md](../CLA.md) states that accepted contributions are published under Apache License 2.0 and also grants Speedykom GmbH permission to use other licence terms. [TRADEMARKS.md](../TRADEMARKS.md) covers the name and logo separately.

## 3. Clear ownership

[GOVERNANCE.md](../GOVERNANCE.md) identifies Speedykom GmbH as steward exercising rights of use in code contributed on its behalf, and describes maintainer decisions, appointments and releases. [CLA.md](../CLA.md) preserves contributor ownership while granting rights for new contributions. These statements do not establish authorization to publish historical contributions or relicense third-party work. The project copyright statement is in [NOTICE](../NOTICE).

## 4. Platform independence

The [component inventory](platform-independence.md) distinguishes mandatory services, optional profiles and separate integrations. Platform independence remains unverified for the selected pgsty/minio and pgsty/mc images and the customised Hop workspace base.

## 5. Documentation

Use the [documentation index](README.md), [technical architecture](architecture.md), [developer guide](developer-guide.md) and [portal user guide](user-guide.md). They describe component connections, startup prerequisites, checks and portal routes; source inspection alone does not prove that these workflows run successfully.

## 6. Mechanisms for extracting data

The software provides API metadata, product-file and preview exports and audit exports; pipeline definition responses are normally JSON encoded strings, and Data Space delivery needs a separately started transfer worker.
See [data portability](data-portability.md) for formats, access boundaries, implementing paths and operator database and object-store migration procedures.

## 7. Privacy and applicable laws

This repository distributes the application software. Reports about content in an operator's instance must go to that operator; reports about project spaces follow [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md). [Privacy and data protection](privacy-and-data-protection.md) describes controller and processor roles, personal-data locations, control limits and operator duties under the EU General Data Protection Regulation and applicable national law, without claiming deployment compliance or certification.

## 8. Open standards and best practices

[Standards and practices](standards-and-practices.md) maps implemented interfaces and data structures to source paths. It also covers image pins, CI checks, licence notices, access controls, upload scanning, audit and translation resources, and maps the Principles for Digital Development to evidence and remaining operator work.

The [dependency audit workflow](../.github/workflows/sca.yml) checks Python and npm dependencies on pull requests, pushes to main and monthly, retaining JSON and TSV evidence with each run.

## 9a. Data privacy and security

The software includes scoped authorization, contract-driven preview masking, encrypted connection secrets, upload scanning and audit records.
[Privacy and data protection](privacy-and-data-protection.md) explains deletion, retention responsibilities and control limits. [SECURITY.md](../SECURITY.md) gives private reporting channels and response aims.

The dependency gate blocks high, critical and unknown risk unless an exact, unexpired acceptance records the reason and tracking reference. Scanner errors and incomplete reports fail the check. See the [dependency policy evidence](standards-and-practices.md#engineering-and-security-practices).

## 9b. Inappropriate and illegal content

[Responsible use](responsible-use.md) gives a content report procedure using existing publication, exposure, product, pipeline, account and audit controls. It states removal limits, including the absence of a tool to redact retained review and audit records, and distinguishes malware scanning from content review. Operators must name a contact and implement the procedure for their instance.

## 9c. Protection from harassment

Project spaces follow [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md), including reporting to hello@speedykom.de and enforcement. [Responsible use](responsible-use.md) sets expectations for operator instances. Invitations, access requests and review comments permit user interaction. Instances need an escalation process, protection against retaliation and safeguards for any underage users.

## AI components and training data

Core bundles no trained model, model weights or training data, and it does not train models. Every AI integration is optional and off by default: see the `AI_*` flags in [.env.example](../.env.example) and the defaults in [backend/core/settings.py](../backend/core/settings.py). When an operator enables one, model execution happens in a separately operated service, not in Core.

When enabled, `ai_model` forwards requests to a separately operated model service ([views.py](../backend/ai_model/views.py)); AI Governance calls a separate service ([client.py](../backend/ai_fabric/client.py)); and Pipeline Copilot routes generation to the provider and model an operator has approved ([copilot.py](../backend/ai_fabric/copilot.py)). The [model policy command](../backend/ai_fabric/management/commands/ensure_copilot_model_policy.py) proposes Groq as its default provider. Operators are responsible for the provider choice and the data sent to these services.

The identities in the [development realm](../keycloak/dev/speedymesh-realm.json) are sample accounts for local use.
