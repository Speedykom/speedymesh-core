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
        
        # filter using only team name
        if team and dp == None:
            queryset = DataContract.objects.filter(team=team)
        # filter using only data product id (foreign key ...)
        elif team == None and dp:
            queryset = DataContract.objects.filter(data_product=dp)
        # filter using data product id & team name
        elif team and dp:
            queryset = DataContract.objects.filter(team=team, data_product=dp)
        # no filters ...
        else:
            queryset = DataContract.objects.all()
        
        # if name of data contract is provided we search without
        # any case sensitive after other filters ...
        if search_name and search_name != '':
            queryset = queryset.filter(name__contains=search_name)
        
        paginator = Paginator(queryset, 6)
        page = request.GET.get('page')
        page_obj = paginator.get_page(page)
        serializer = self.serializer_class(page_obj.object_list, many=True)
        
        if int(page) > paginator.num_pages:
            return Response({
                "error": "page not found"
            }, status = status.HTTP_404_NOT_FOUND)
        else:
            return Response({
                'i': int(page),
                # number of all pages..
                'n': paginator.num_pages,
                'data': serializer.data
            })
