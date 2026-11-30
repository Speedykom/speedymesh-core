"""Give governed Pipeline Copilot an approved model in AI Governance.

Governance never lends the environment model policy to ``pipeline_copilot``:
without a database profile and an activated deployment policy every Copilot
reserve fails with MODEL_POLICY_UNAVAILABLE. This registers the profile the
feature is approved for (FEATURE_CONFIG ``approved_model_profile_ids``) and
activates a policy pointing at it -- each step only when it is missing, so the
command is idempotent and can be run repeatedly.
"""

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from ai_fabric.client import AIGovernanceClient, AIGovernanceError
from ai_fabric.copilot import FEATURE_ID, copilot_is_governed
from ai_fabric.services import feature_configuration

ACTOR = "system:ensure_copilot_model_policy"
PLATFORM = {"scope_type": "platform", "actor_subject": ACTOR}


class Command(BaseCommand):
    help = "Register and activate the approved Pipeline Copilot model policy in AI Governance."

    def add_arguments(self, parser):
        parser.add_argument("--profile-id", default="pipeline-copilot-default")
        parser.add_argument("--policy-id", default="pipeline-copilot-v1")
        parser.add_argument("--provider", default="groq")
        parser.add_argument("--model", default="openai/gpt-oss-120b")
        parser.add_argument("--api-base", default="https://api.groq.com/openai/v1")
        parser.add_argument("--credential-ref", default="secret://pipeline-copilot/groq-api-key")

    def handle(self, *args, **options):
        if not copilot_is_governed():
            self.stdout.write("Governed Pipeline Copilot is disabled; nothing to do.")
            return

        client = AIGovernanceClient()
        deployment_id = feature_configuration(FEATURE_ID).get("deployment_id", settings.AI_GOVERNANCE["DEPLOYMENT_ID"])
        profile_id = options["profile_id"]
        policy_id = options["policy_id"]
        request_id = "ensure-copilot-model-policy"
        try:
            profiles = client.get_admin_read("model_profiles", params=PLATFORM, request_id=request_id)
            if not any(item.get("profile_id") == profile_id for item in profiles.get("results") or []):
                client.create_model_profile(
                    payload={
                        **PLATFORM,
                        "profile_id": profile_id,
                        "label": "Pipeline Copilot approved model",
                        "provider": options["provider"],
                        "model": options["model"],
                        "api_base": options["api_base"],
                        "credential_ref": options["credential_ref"],
                        "reason": "Governed Pipeline Copilot model profile",
                    },
                    request_id=request_id,
                )
                self.stdout.write(f"Registered model profile {profile_id}.")

            scope = {**PLATFORM, "deployment_id": deployment_id, "feature_id": FEATURE_ID}
            policies = client.get_admin_read("model_policies", params=scope, request_id=request_id)
            active_policy_id = policies.get("active_policy_id") or ""
            if active_policy_id == policy_id:
                self.stdout.write(f"Pipeline Copilot already has active policy {active_policy_id} on {deployment_id}.")
                return
            if not any(item.get("policy_id") == policy_id for item in policies.get("results") or []):
                client.create_model_policy(
                    payload={
                        **PLATFORM,
                        "deployment_id": deployment_id,
                        "feature_id": FEATURE_ID,
                        "policy_id": policy_id,
                        "profile_id": profile_id,
                        "reason": "Governed Pipeline Copilot model policy",
                    },
                    request_id=request_id,
                )
            client.activate_model_policy(
                policy_id,
                payload={
                    **scope,
                    "expected_active_policy_id": active_policy_id,
                    "policy_scope_type": "deployment",
                    "reason": "Governed Pipeline Copilot model policy",
                },
                request_id=request_id,
            )
        except AIGovernanceError as error:
            raise CommandError(f"{error.code}: {error.message} {error.errors or ''}".strip()) from error
        self.stdout.write(f"Activated {policy_id} ({profile_id}) for {FEATURE_ID} on {deployment_id}.")
