from rest_framework import viewsets, status
from .models import DataContract
from .searializers import DataContractSerializer
from rest_framework.response import Response
from django.core.paginator import Paginator

class FindDataContractsFiltered(viewsets.ViewSet):
    """
    ModelViewSet for filtering data contracts by team or data product or both ...
    """
    
    keycloak_scopes = {
        "GET": "data-contract:read"
    }    

    serializer_class = DataContractSerializer
    
    def list(self, request):
        team = request.GET.get('team')
        dp = request.GET.get('dataproduct')
        search_name = request.GET.get('search_name')
        
        # filter queryset based on parameters
        if team and dp is None:
            queryset = DataContract.objects.filter(team=team)
        elif team is None and dp:
            queryset = DataContract.objects.filter(data_product=dp)
        elif team and dp:
            queryset = DataContract.objects.filter(team=team, data_product=dp)
        else:
            queryset = DataContract.objects.all()
        
        # case insensitive search by name
        if search_name:
            queryset = queryset.filter(name__icontains=search_name)
        
        paginator = Paginator(queryset, 6)  # page size of 6
        page = request.GET.get('page')

        if page is None:
            page = 1
        else:
            page = int(page)

        try:
            page_obj = paginator.get_page(page)
        except Exception:
            return Response({
                "error": "Invalid page number"
            }, status=status.HTTP_404_NOT_FOUND)

        if page > paginator.num_pages:
            return Response({
                "error": "Page not found"
            }, status=status.HTTP_404_NOT_FOUND)

        serializer = self.serializer_class(page_obj.object_list, many=True)
        
        return Response({
            'i': page,
            'n': paginator.num_pages,
            'data': serializer.data
        })
