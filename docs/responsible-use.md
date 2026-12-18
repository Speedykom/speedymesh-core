# Responsible use

SpeedyMesh Core is data integration and sharing software, not a social platform.
Invitations, access requests and review comments permit user interaction. Instances need an escalation process, protection against retaliation and safeguards for any underage users.
Operators must define acceptable use for their instance and the data it handles.

## User-generated content and removal

Users can supply product and contract descriptions, pipeline descriptions, access-request purposes and response notes, and publication-review comments.
Uploaded source files, pipeline XML and avatar images are also user-supplied content.
Do not upload unlawful material, credentials or personal records that the operator is not authorized to process.

Authorized users can edit products and contracts through their APIs, delete eligible private or team products and unreferenced contracts, and remove pipelines through the pipeline API.
Product cleanup calls Superset and Airflow before removing stored objects and can stay pending when those services are not running.
Account controls include archive, disable and permanent delete, with role and organization checks.
Use the Accounts page at `/accounts` or the documented API, and reassign administrator responsibilities before deleting protected administrator accounts.

Review comments form part of approval records in `backend/dataspace_approval/models.py`.
The repository provides no tool to redact retained review and audit records.

## Handling a content report

This repository distributes the application software. Reports about content in an operator's instance must go to that operator; reports about project spaces follow [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md). Each operator must name a contact for reports about its instance.

1. The contact records the affected resource, reported harm and a safe way to reply, without copying unlawful material into the report.
2. The operator triages urgency, access, privacy and legal duties, including suspected child sexual abuse material; content that is illegal must be reported to the competent authority as required by local law.
3. An authorized product owner can revoke an exposure with `DELETE /api/external/v1/dataproduct/revoke/<token>`; a tenant's Data Space manager can revoke a live publication with a reason at `POST /api/dataspace-approvals/live-publications/<id>/revoke/`. Publication revocation does not cancel already accepted transfers or recall delivered files.
4. An authorized user can delete an eligible private or team product, or remove a pipeline and its active HPL file with `DELETE /api/pipeline/delete/<name>`. Pipeline deletion retains an HPL recovery copy; source-file uploads use a separate storage prefix and are not removed by it. Verify cleanup before recording removal as complete.
5. An authorized administrator can disable or remove an eligible account through `/accounts` or the account API, after reassigning protected administrator responsibilities. Account deletion does not erase all related records.
6. The operator records the decision, reasons, actions and unresolved cleanup; authorized callers can export visible audit records at `/api/audit-logs/export/` in CSV or JSON, subject to scope and export limits.
7. The contact tells the reporter what was done and what remains, without disclosing other users' personal data, and offers an appeal to the operator for review by another responsible person.

The product API cannot make a public product private or delete it, or make a team product private.
The report procedure does not provide complete removal for public products, source uploads or retained review and audit content. These cases require a separate documented and verified procedure.

## Uploaded files

Pipeline and schema-import uploads call ClamAV, and a scanner outage returns an error rather than accepting an unscanned file.
Pipeline source-file uploads also enforce extension and MIME checks, and upload limits are defined under `upload-policy/`.
Malware scanning is not a review of legality, harassment, accuracy or the right to publish a dataset. Operators must supply a reporting contact, restrict publication permissions and act on reports.

Browse [the upload scanner client](../backend/utils/clamav.py), [scanner configuration](../clamav/) and [upload policy](../upload-policy/).

## Project spaces and incidents

Project issues, pull requests and other community spaces follow [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md). Report abusive or harassing behavior to hello@speedykom.de. The conduct policy describes investigation and enforcement, including removal of contributions and restrictions on participation.

Report vulnerabilities through the channels in [SECURITY.md](../SECURITY.md). For an operator's instance, report unlawful content, misuse or personal-data concerns to that operator. See [privacy and data protection](privacy-and-data-protection.md) for deployment responsibilities.
