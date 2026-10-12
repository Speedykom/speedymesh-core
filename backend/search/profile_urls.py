from django.urls import path

from .profile_views import ProfileView

urlpatterns = [
    path("user/<str:identifier>/", ProfileView.as_view(profile_type="user"), name="user-profile"),
    path("team/<str:identifier>/", ProfileView.as_view(profile_type="team"), name="team-profile"),
    path(
        "organization/<str:identifier>/",
        ProfileView.as_view(profile_type="organization"),
        name="organization-profile",
    ),
]
