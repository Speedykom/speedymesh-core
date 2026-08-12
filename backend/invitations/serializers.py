from rest_framework import serializers

from .models import UserInvitation


class UserInvitationSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserInvitation
        fields = [
            "id",
            "invited_email",
            "invited_role",
            "inviter_role",
            "target_id",
            "status",
            "created_at",
            "expires_at",
        ]
        read_only_fields = fields
