
from django.urls import path
from .views import TagViewSet 

urlpatterns = [
    
    path('', TagViewSet.as_view({'get': 'list_tags'}), name='tag-list'),
    

    path('create/', TagViewSet.as_view({'post': 'create'}), name='tag-create'),
]
