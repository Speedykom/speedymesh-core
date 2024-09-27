from rest_framework import viewsets, status
from rest_framework.response import Response
from .serializers import DataContractSerializer
from utils.minio import client
from minio.error import S3Error
from minio.versioningconfig import VersioningConfig, ENABLED
import io
from utils.yaml_generator import DataContractYamlGenerator
import os

class DataContractCreationViewSet(viewsets.ViewSet):
    """
        A ModelViewSet used for only data contract creation
    """
    
    keycloak_scopes = {
        "POST": "data-contract:add"
    }
    
    def create(self, request):
        """
           A method used to create a new data contract i postgres database and 
           store its equivalent YAML file in minio bucket as an object
           with default versioning "0.0.1 + data contract name.yaml"
           and when any updates occurs the version should increment by one 
           ex: 0.0.2 ...
        """
        bucket_name = os.getenv("DATA_CONTRACTS_BUCKET")
        serializer = DataContractSerializer(data=request.data)
        if serializer.is_valid():
            try:
                if not client.bucket_exists(bucket_name):
                    client.make_bucket(bucket_name)
            except S3Error as e:
                return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            client.set_bucket_versioning(bucket_name, VersioningConfig(ENABLED))
            new_data_contract = serializer.save()
            
            yaml_generator = DataContractYamlGenerator()
            yaml_string = yaml_generator.generateDataContractYaml(new_data_contract)
            yaml_file = io.BytesIO(io.StringIO(yaml_string).getvalue().encode('utf-8'))
            object_name = f"{new_data_contract.name}.yaml"
            client.put_object(
              bucket_name,
              object_name,
              data=yaml_file,
              length=len(yaml_file.getvalue()),
              metadata= {
                # bucket versioning is enabled, and initial version is 0.0.1
                # in any update we get old version from headers of this object and we set
                # a new incremented version ...
                "Custom-Version": "0.0.1"    
              },
              content_type="application/x-yaml"
            )     
            return Response(DataContractSerializer(new_data_contract).data, status=status.HTTP_201_CREATED)
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    # this method used for testing, since another member is workig on it 
    # we delete this comments in conflict merging
    # def list(self, request):
    #     data_contracts = DataContract.objects.all()
    #     serializer = DataContractSerializer(data_contracts, many=True)
    #     return Response(serializer.data)
