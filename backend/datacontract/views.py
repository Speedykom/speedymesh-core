from rest_framework import viewsets, status
from rest_framework.response import Response
from .serializers import DataContractSerializer
from utils.minio import client
from minio.error import S3Error
import io
from utils.yaml_generator import DataContractYamlGenerator
import os
import json
import yaml
from rest_framework.viewsets import ViewSet
from .models import DataContract
from django.utils import timezone
from django.core.paginator import Paginator, PageNotAnInteger, EmptyPage

class DataContractViewSet(viewsets.ViewSet):
    """
    ViewSet for creating, retrieving, updating, and deleting DataContract objects in the DB.
    """
    
    """keycloak_scopes = {
        "GET": "data-contract:read",
        "PUT": "data-contract:update",
        "DELETE": "data-contract:delete",
        "POST": "data-contract:add"
    }"""
    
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
        page_number = request.GET.get('page', 1)
        
        try:
            page_obj = paginator.page(page_number)
        except PageNotAnInteger:
            return Response({"error": "Invalid page number"}, status=status.HTTP_400_BAD_REQUEST)
        except EmptyPage:
            return Response({"error": "Page not found"}, status=status.HTTP_404_NOT_FOUND)
        
        serializer = self.serializer_class(page_obj.object_list, many=True)
        
        return Response({
            'i': page_obj.number,
            'n': paginator.num_pages,
            'data': serializer.data
        })

    
    def retrieve(self, request, pk=None):
        """Retrieve a specific DataContract by ID"""
        try:
            data_contract = DataContract.objects.get(id=pk)
            serializer = DataContractSerializer(data_contract)
            return Response(serializer.data, status=status.HTTP_200_OK)
        except DataContract.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)
        

    def update(self, request, pk=None):
        """Update an existing DataContract"""
        try:
            data_product = DataContract.objects.get(id=pk)
        except DataContract.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)

        serializer = DataContractSerializer(data_product, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save(last_update=timezone.now().date())
            return Response(serializer.data, status=status.HTTP_200_OK)
        else:
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def destroy(self, request, pk=None):
        """Delete a DataContract from the database"""
        try:
            data_contract = DataContract.objects.get(id=pk)
            data_contract.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except DataContract.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)
    
    def create(self, request):
        """
           A method used to create a new data contract i postgres database and 
           store its equivalent YAML file in minio bucket
        """
        bucket_name = os.getenv("DATA_CONTRACTS_BUCKET")
        serializer = DataContractSerializer(data=request.data)
        if serializer.is_valid():
            try:
                if not client.bucket_exists(bucket_name):
                    client.make_bucket(bucket_name)
            except S3Error as e:
                return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            
            json_data = json.dumps(serializer.validated_data)
            new_data_contract = serializer.save()
            
            yaml_generator = DataContractYamlGenerator()
            yaml_string = yaml.dump(json.loads(json_data), default_flow_style=False)
            yaml_file = io.BytesIO(io.StringIO(yaml_string).getvalue().encode('utf-8'))
            object_name = f"{new_data_contract.name}.yaml"
            client.put_object(
              bucket_name,
              object_name,
              data=yaml_file,
              length=len(yaml_file.getvalue()),
              metadata= {
                "Custom-Version": "0.0.1"    
              },
              content_type="application/x-yaml"
            )     
            return Response(DataContractSerializer(new_data_contract).data, status=status.HTTP_201_CREATED)
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
