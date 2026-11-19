import json
import logging
import os
from io import BytesIO

import pandas as pd
import pyarrow.parquet as pq
import requests
import yaml
from django.core.exceptions import ObjectDoesNotExist
from django.http import JsonResponse
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from minio.error import S3Error
from rest_framework.decorators import action
from rest_framework.viewsets import ViewSet

from data_product.models import DataProduct
from utils.decorators import object_access_required
from utils.keycloak_auth import DataProductScope, user_has_dp_permission
from utils.minio import client

logger = logging.getLogger(__name__)


def may_consume_product(request, pk=None, *args, **kwargs):
    """Authorise the caller against the addressed product.

    The declared scope only proves the caller may use this endpoint. Without
    this check any authenticated user could name someone else's product id and
    have the backend read that owner's objects with its own MinIO credentials.

    CONSUME rather than VIEW, because this endpoint reads the product's rows
    and forwards them, which is data consumption and not metadata browsing.
    It matches the check the data product download path already applies.
    """
    if not pk:
        return False
    return user_has_dp_permission(request, pk, DataProductScope.CONSUME) is True


class DataProductAssistantView(ViewSet):
    keycloak_scopes = {
        "POST": "data-product:add",
    }

    @swagger_auto_schema(
        operation_summary="Analyse a data product with AI",
        operation_description="Reads the data product's Parquet and YAML files from MinIO, then forwards them along with a user question to the AI model service for analysis.",
        tags=["AI Model"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["question"],
            properties={
                "question": openapi.Schema(
                    type=openapi.TYPE_STRING, description="Question to ask about the data product"
                ),
            },
        ),
        responses={
            200: openapi.Response(description="AI model analysis result"),
            404: "Data product not found",
            500: "Failed to read data or AI model error",
        },
    )
    @action(detail=True, methods=["post"], url_path="query-model")
    @object_access_required(may_consume_product)
    def analyse_data(self, request, pk=None):
        try:
            data_product = DataProduct.objects.get(id=pk)
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET")
            minio_data = self.read_data_from_minio(str(data_product.owner_key()), data_product.name)

            minio_content = {}
            for file_path in minio_data:
                file_obj = client.get_object(bucket_name, file_path)
                file_data = file_obj.read()
                file_buffer = BytesIO(file_data)
                extension = file_path.split(".")[-1].lower()

                type_file = extension if extension in ["parquet", "csv", "yaml", "yml", "txt", "json"] else " "

                key = f"{type_file}_data"

                if extension == "parquet":
                    minio_content[key] = self.read_parquet(file_buffer)
                # elif extension == 'csv':
                #     minio_content[key] = self.read_csv(file_buffer)
                elif extension in ["yaml", "yml"]:
                    minio_content[key] = self.read_yaml(file_buffer)
                # elif extension == 'txt':
                #     minio_content[key] = self.read_txt(file_buffer)
                # elif extension == 'json':
                #     minio_content[key] = self.read_json(file_buffer)
                else:
                    pass

        except ObjectDoesNotExist:
            return JsonResponse({"error": "Data product not found"}, status=404)
        except Exception as e:
            return JsonResponse({"error": f"Failed to read data: {str(e)}"}, status=500)
        question = request.data.get("question")

        parquet_data = json.dumps(minio_content.get("parquet_data", {}), default=str)
        # yaml_data = json.dumps(minio_content.get('yaml_data', {}))

        try:
            if request.data.get("suggestion"):
                response = requests.post(
                    "http://model_api:1111/query",
                    json={
                        "parquet_data": parquet_data,
                        "data_type": request.data.get("dataType"),
                        "suggestion": request.data.get("suggestion"),
                        "product_name": data_product.name,
                    },
                    timeout=60,
                )
            else:
                response = requests.post(
                    "http://model_api:1111/query",
                    json={
                        "question": question,
                        "parquet_data": parquet_data,
                        "data_type": request.data.get("dataType"),
                        "product_name": data_product.name,
                    },
                    timeout=60,
                )
            response.raise_for_status()
        except requests.exceptions.RequestException as e:
            return JsonResponse({"error": f"Failed to query model API: {str(e)}"}, status=500)

        try:
            model_response = response.json()
            return JsonResponse(model_response)
        except ValueError:
            return JsonResponse({"error": "Invalid response from model API"}, status=500)

    def read_data_from_minio(self, user_id, dp_name):
        try:
            bucket_name = os.getenv("DATA_PRODUCTS_BUCKET")
            files = []
            extensions = (".parquet", ".csv", ".yaml", ".yml", ".xlsx", ".xls", ".txt", ".json")
            objects = client.list_objects(
                bucket_name,
                prefix=f"{user_id}/{dp_name}/",
            )
            for obj in objects:
                if not obj.object_name.endswith("/") and obj.object_name.lower().endswith(extensions):
                    files.append(obj.object_name)
            return files
        except S3Error:
            logger.exception("Failed to read AI model input from MinIO")
            return None

    def read_parquet(self, file_obj):
        table = pq.read_table(file_obj)
        df = table.to_pandas()
        df = df.replace({pd.NaT: None})
        return df.to_dict()

    def read_csv(self, file_obj):
        df = pd.read_csv(file_obj)
        return df.to_dict()

    def read_yaml(self, file_obj):
        return yaml.safe_load(file_obj)

    def read_txt(self, file_obj):
        return file_obj.read().decode("utf-8")

    def read_json(self, file_obj):
        return json.load(file_obj)
