from django.shortcuts import render
from rest_framework import viewsets
from .models import DataContract
from .searializers import DataContractSerializer
from rest_framework.response import Response
from rest_framework.decorators import action
from rest_framework import status
from datetime import datetime


class findDataContractsFiltered(viewsets.ViewSet):
    """
        viewset for filtering data contracts by date interval, version & name ...
    """
    
    queryset = DataContract.objects.all()
    serializer = DataContractSerializer
    
    @action(detail=False, methods=['get'])
    def filter_by_date_interval(self, request):
        """
            get data contracts within a specified date range
        """
        
        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')
        
        try:
            start_date = datetime.fromisoformat(start_date).date()
            end_date = datetime.fromisoformat(end_date).date()
        except ValueError:
            return Response({'error': 'Invalid date format. Use YYYY-MM-DD.'}, status=status.HTTP_400_BAD_REQUEST)
        
        if not start_date or not end_date or (start_date > end_date):
            return Response({'error': 'valdiation error'}, status=status.HTTP_400_BAD_REQUEST)
        
        res = self.queryset.filter(creation_date__range=(start_date, end_date))
        serializer = self.serializer(res, many=True)
        return Response(serializer.data)
    
    def filter_by_version(self, request):
        """"""
        pass
        
    def filter_by_name(self, request):
        """"""
        pass
    
        
        
