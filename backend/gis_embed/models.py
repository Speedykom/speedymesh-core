from django.db import models


class GISEmbedGrant(models.Model):
    grant_id = models.UUIDField(primary_key=True, editable=False)
    sub_hash = models.CharField(max_length=64, db_index=True)
    subject = models.CharField(max_length=255)
    map_id = models.UUIDField()
    expires_at = models.DateTimeField(db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "gis_embed_grant"

    def __str__(self):
        return f"GISEmbedGrant({self.grant_id})"
