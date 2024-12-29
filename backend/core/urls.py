from django.contrib import admin
from django.urls import path, include, re_path
from django.conf.urls.static import static
from django.conf import settings
from api import views
from hop.views import HopProxyAPIView, NewHopInstancesView
from rest_framework_swagger.views import get_swagger_view

schema_view = get_swagger_view(title='Speedymesh API')

urlpatterns = [
    path("api/", include("api.urls")),
    path("admin/", admin.site.urls),
    # For swagger
    path('swagger/', schema_view),
    re_path(r'^hop/(?P<path>.*)$', HopProxyAPIView.as_view()),
]

if settings.DEBUG:
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)
