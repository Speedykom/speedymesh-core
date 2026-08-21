import uuid

from django.db import models


class NotificationManager(models.Manager):
    def get_queryset(self):
        return super().get_queryset().filter(deleted_at__isnull=True)


class Notification(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_id = models.CharField(max_length=255, db_index=True)
    title = models.CharField(max_length=255)
    message = models.TextField()
    type = models.CharField(max_length=50)
    read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    metadata = models.JSONField(null=True, blank=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    objects = NotificationManager()
    all_objects = models.Manager()  # noqa: DJ012 -- ruff misreads a 2nd manager after a custom one as a field

    class Meta:
        ordering = ["-created_at"]
        db_table = "notifications"

    def __str__(self):
        return f"Notification({self.id}, {self.title})"
