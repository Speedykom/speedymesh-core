# this file is used to differentiate publicly shared urls 
# to avoid conflicts with the viewset's get methods 
# related to data products

import os
import pandas as pd
import io
from django.http import HttpResponse, JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from rest_framework.decorators import permission_classes
from rest_framework.permissions import AllowAny
from minio.error import S3Error
from .models import ExposedDataProduct, DataProduct
import logging
from utils.minio import client


logger = logging.getLogger(__name__)

@csrf_exempt
@require_http_methods(["GET"])
def exposed_data_product_metadata(request, token):
    """get metadata about an exposed data product"""
    try:
        exposure = ExposedDataProduct.objects.get(token_value=token)
        if not exposure.is_accessible():
            return JsonResponse({"error": "access expired" if exposure.is_expired() else "access revoked"}, status=403)

        base_url = request.build_absolute_uri('/').rstrip('/')
        base_download_url = f"{base_url}/api/external/v1/exposed/{token}/download"
        
        download_urls = {
            'parquet': f"{base_download_url}?format=parquet",
            'csv': f"{base_download_url}?format=csv",
            'excel': f"{base_download_url}?format=excel"
        }

        metadata = {
            'file_name': exposure.file_name,
            'file_size': exposure.file_size,
            'format': 'parquet',
            'created_at': exposure.created_at.isoformat(),
            'expires_at': exposure.expires_at.isoformat() if exposure.expires_at else None,
            'duration': exposure.get_duration_display(),
            'is_expired': exposure.is_expired(),
            'download_urls': download_urls
        }

        return JsonResponse(metadata)

    except ExposedDataProduct.DoesNotExist:
        return JsonResponse({"error": "invalid token"}, status=404)

@csrf_exempt
@require_http_methods(["GET"])
def download_exposed_data_product(request, token):
    """download an exposed data product"""
    logger.info(f"Download request - token: {token}, query_params: {request.GET}")
    
    try:
        exposure = ExposedDataProduct.objects.get(token_value=token)
        if not exposure.is_accessible():
            return JsonResponse({"error": "access expired" if exposure.is_expired() else "access revoked"}, status=403)

        data_product = DataProduct.objects.get(id=exposure.data_product_id)
        output_format = request.GET.get("format", "parquet").lower()
        
        if output_format not in ['parquet', 'csv', 'excel']:
            return JsonResponse({"error": "unsupported format. Use: parquet, csv, or excel"}, status=400)

        file_path = _get_file_from_minio(data_product.owner_id, data_product.name)
        if not file_path:
            return JsonResponse({"error": "file not found"}, status=404)

        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
        response = client.get_object(bucket_name, file_path)
        parquet_data = response.read()

        converted_data, content_type = _convert_parquet_to_format(parquet_data, output_format)
        base_filename = os.path.splitext(exposure.file_name or "file")[0]
        extension = {'parquet': '.parquet', 'csv': '.csv', 'excel': '.xlsx'}[output_format]

        http_response = HttpResponse(converted_data, content_type=content_type)
        http_response['Content-Disposition'] = f'attachment; filename="{base_filename}{extension}"'
        http_response['Content-Length'] = len(converted_data)
        
        logger.info(f"download successful - format: {output_format}, size: {len(converted_data)} bytes")
        return http_response

    except ExposedDataProduct.DoesNotExist:
        return JsonResponse({"error": "invalid token"}, status=404)
    except Exception as e:
        logger.error(f"Download error: {e}", exc_info=True)
        return JsonResponse({"error": "internal server error"}, status=500)

def _get_file_from_minio(dp_owner_id, dp_name):
    try:
        bucket_name = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")
        prefix = f"{dp_owner_id}/{dp_name}/"
        objects = client.list_objects(bucket_name, prefix=prefix, recursive=True)
        for obj in objects:
            if obj.object_name.lower().endswith('.parquet'):
                return obj.object_name
        return None
    except S3Error:
        return None

def _convert_parquet_to_format(parquet_data, output_format):
    df = pd.read_parquet(io.BytesIO(parquet_data))

    if output_format == 'csv':
        output = io.StringIO()
        df.to_csv(output, index=False)
        return output.getvalue().encode(), 'text/csv'
    elif output_format == 'excel':
        output = io.BytesIO()
        with pd.ExcelWriter(output, engine='openpyxl') as writer:
            df.to_excel(writer, index=False)
        return output.getvalue(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    elif output_format == 'parquet':
        return parquet_data, 'application/octet-stream'
    else:
        raise ValueError(f"unsupported format: {output_format}")
