from django.urls import path

from .views import SearchView

# Mounted at /api/search/ by api.urls, whether or not any optional module is on.
urlpatterns = [path("", SearchView.as_view(), name="search")]
