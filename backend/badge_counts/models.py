from django.db import models


class BadgeSeen(models.Model):
    """When a user last looked at one of the places that carry a count badge.

    Whatever changed after `seen_at` is "new" for that user and place.
    """

    class Place(models.TextChoices):
        REQUESTS_RECEIVED = "requests_received", "Access requests received"
        REQUESTS_MINE = "requests_mine", "My access request answers"
        PRODUCTS_TEAM = "products_team", "New team data products"
        PRODUCTS_GRANTED = "products_granted", "Newly granted data products"
        CONTRACTS_GRANTED = "contracts_granted", "Newly granted data contracts"

    user_id = models.CharField(max_length=255, help_text="Keycloak user ID (sub).")
    place = models.CharField(max_length=40, choices=Place.choices)
    seen_at = models.DateTimeField()

    class Meta:
        db_table = "badge_counts_seen"
        constraints = [
            models.UniqueConstraint(fields=["user_id", "place"], name="unique_badge_seen_per_user_place"),
        ]

    def __str__(self):
        return f"{self.user_id}: {self.place}"
