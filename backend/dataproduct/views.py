from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from utils.minio import client
from minio.error import S3Error

class ObjectVersionListView(APIView):
    keycloak_scopes = {
        "GET": "data-product:read",
        "POST": "data-product:write",
        "PUT": "data-product:update",
        "DELETE": "data-product:delete",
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

    def post(self, request, object_name):
        """
        Create a new version of a specific object in the MinIO bucket.
        """
        bucket_name = 'data-products'

        try:
            # Assuming we are uploading the data product parquet file to MinIO to create a new version
            file = request.FILES['file']  # Assuming file upload is part of request
            client.put_object(bucket_name, object_name, file, file.size)

            return Response(
                {"status": "success", "message": f"New version of {object_name} created successfully"},
                status=status.HTTP_201_CREATED
            )

        except S3Error as e:
            return Response(
                {"status": "error", "message": f"Unable to create a new version for {object_name}: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def put(self, request, object_name, version_id):
        """
        Update a specific version of an object in the MinIO bucket.
        """
        bucket_name = 'data-products'

        try:
            # Perform update (this can vary depending on use case)
            # For example, you might want to update metadata, or replace an object version
            file = request.FILES['file']  # New file version uploaded
            client.put_object(bucket_name, object_name, file, file.size, version_id=version_id)

            return Response(
                {"status": "success", "message": f"Version {version_id} of {object_name} updated successfully"},
                status=status.HTTP_200_OK
            )

        except S3Error as e:
            return Response(
                {"status": "error", "message": f"Unable to update version {version_id} of {object_name}: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def delete(self, request, object_name, version_id):
        """
        Delete a specific version of an object in the MinIO bucket.
        """
        bucket_name = 'data-products'

        try:
            # Remove a specific version
            client.remove_object(bucket_name, object_name, version_id=version_id)

            return Response(
                {"status": "success", "message": f"Version {version_id} of {object_name} deleted successfully"},
                status=status.HTTP_200_OK
            )

        except S3Error as e:
            return Response(
                {"status": "error", "message": f"Unable to delete version {version_id} of {object_name}: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
