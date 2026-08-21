"""
Policy Team URL Configuration
"""

from django.urls import path

from .views import PolicyTeamMemberView, PolicyTeamMigrationView, PolicyTeamView

urlpatterns = [
    path("", PolicyTeamView.as_view(), name="policy-team"),
    path("migrate/", PolicyTeamMigrationView.as_view(), name="policy-team-migrate"),
    path("members/<str:user_id>/", PolicyTeamMemberView.as_view(), name="policy-team-member"),
]
