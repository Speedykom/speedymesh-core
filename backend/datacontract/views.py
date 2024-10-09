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

class DataContractViewSet(viewsets.ViewSet):
    """
        A ModelViewSet used for only data contract creation
    """
    
    # keycloak_scopes = {
    #     "POST": "data-contract:add"
    # }
    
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
