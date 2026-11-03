import secrets
import uuid
from datetime import timedelta

from django.db import models
from django.utils.timezone import now

INVITATION_EXPIRY_DAYS = 30
INVITATION_MESSAGE_MAX_LENGTH = 300
INVITATION_LANGUAGES = ("EN", "FR")


class UserInvitation(models.Model):
    STATUS_PENDING = "pending"
    STATUS_ACCEPTED = "accepted"
    STATUS_EXPIRED = "expired"
    STATUS_CANCELLED = "cancelled"

    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_ACCEPTED, "Accepted"),
        (STATUS_EXPIRED, "Expired"),
        (STATUS_CANCELLED, "Cancelled"),
    ]

    ROLE_CHOICES = [
        ("organization_admin", "Organization Admin"),
        ("team_admin", "Team Admin"),
        ("standard_user", "Standard User"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    invited_email = models.EmailField()
    inviter_id = models.CharField(max_length=255)
    inviter_role = models.CharField(max_length=100)
    invited_role = models.CharField(max_length=100, choices=ROLE_CHOICES)
    target_id = models.CharField(max_length=255, null=True, blank=True)
    message = models.TextField(null=True, blank=True)
    # The language the inviter picked, so a resend goes out in the same one.
    language = models.CharField(max_length=2, default="EN")
    token = models.CharField(max_length=64, unique=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Invitation({self.invited_email}, {self.invited_role}, {self.status})"

    def save(self, *args, **kwargs):
        if not self.token:
            self.token = secrets.token_urlsafe(32)
        if not self.expires_at:
            self.expires_at = now() + timedelta(days=INVITATION_EXPIRY_DAYS)
        super().save(*args, **kwargs)

    def is_expired(self):
        return now() > self.expires_at
