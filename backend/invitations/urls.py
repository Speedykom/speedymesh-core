from django.urls import path

from . import views

urlpatterns = [
    path("", views.InvitationListView.as_view()),
    path("validate/<str:token>/", views.InvitationValidateView.as_view()),
    path("accept/<str:token>/", views.InvitationAcceptView.as_view()),
    path("<uuid:pk>/", views.InvitationDetailView.as_view()),
    path("<uuid:pk>/resend/", views.InvitationResendView.as_view()),
    path("check-email/", views.InvitationCheckEmailView.as_view()),
]
