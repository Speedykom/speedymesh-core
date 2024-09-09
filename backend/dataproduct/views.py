from django.shortcuts import render

# Create your views here.
=======
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from utils.minio import client
from minio.error import S3Error

class ObjectVersionListView(APIView):
    keycloak_scopes = {
        "GET": "pipeline:read",
    }

    def get(self, request, object_name):
        """
        List all versions of a specific object in the MinIO bucket.
        The object name is passed directly as part of the URL.
        """
        bucket_name = 'data-products' 

        try:
            # Fetch object versions
            versions = client.list_objects(
                bucket_name, 
                prefix=object_name, 
                include_version=True  # This will include version IDs in the result
            )

            version_list = []
            for version in versions:
                version_list.append({
                    'object_name': version.object_name,
                    'version_id': version.version_id,
                    'is_latest': version.is_latest,
                    'last_modified': version.last_modified,
                    'size': version.size,
                    'etag': version.etag,
                })

            return Response(
                {"status": "success", "versions": version_list}, 
                status=status.HTTP_200_OK
            )

        except S3Error as e:
            return Response(
                {"status": "error", "message": f"Unable to fetch versions for {object_name}: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
