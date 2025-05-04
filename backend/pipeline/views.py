from io import BytesIO
import os
import json
import re
import docker
import requests
from .metadata_helper import (
    get_pipeline_metadata,
    save_pipeline_metadata,
    update_pipeline_metadata,
)
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from utils.minio import client
from minio.commonconfig import CopySource, REPLACE
from datetime import datetime
from data_product.models import DataProduct
from utils.keycloak_auth import retrieve_current_user_id, get_current_user_id
from utils.hop_pipeline_generator import generate_hop_pipeline, validate_transforms
from rest_framework.parsers import MultiPartParser
from .validator import check_pipeline_validity
import pyclamd
import time
import logging
from datetime import datetime, timedelta
from hop.instances import user_instances
from urllib.parse import urljoin
from utils.decrypt_password import decrypt_password
from utils.update_hpl_file import update_hpl_file_password, update_hpl_file_data
minio_url = os.getenv("MINIO_URL")
minio_access_key = os.getenv("MINIO_ACCESS_KEY")
minio_secret_key = os.getenv("MINIO_SECRET_KEY")
minio_ftp_server = os.getenv("MINIO_HOST")
minio_ftp = f"{minio_access_key}:{minio_secret_key}@{minio_ftp_server}"
class AirflowInstance:
    url = os.getenv("AIRFLOW_API")
    username = os.getenv("AIRFLOW_USER")
    password = os.getenv("AIRFLOW_PASSWORD")


class EditAccessProcess:
    def __init__(self, file):
        self.file = file
        self.max_retries = 5
        self.retry_interval = 1

    def request_edit(self, path):
        payload = json.dumps(path)
        for attempt in range(self.max_retries):
            try:
                with open(self.file, "w") as config:
                    config.write(payload)
                logging.info(f"File {self.file} successfully written.")
                break

            except (OSError, IOError) as e:
                logging.error(f"Error writing to file {self.file}: {str(e)}")

                if attempt < self.max_retries - 1:
                    logging.info(
                        f"Retrying to write to {self.file} in {self.retry_interval} seconds..."
                    )
                    time.sleep(self.retry_interval)
                else:
                    logging.error(f"Failed to write to {self.file} after {self.max_retries} attempts.")
                    raise Exception(f"Failed to edit file {self.file} after {self.max_retries} attempts.")

                    logging.error(
                        f"Failed to write to {self.file} after {self.max_retries} attempts."
                    )
                    raise Exception(
                        f"Failed to edit file {self.file} after {self.max_retries} attempts."
                    )

    def remote_request_edit(self, payload):
        for attempt in range(self.max_retries):
            try:
                data = BytesIO(json.dumps(payload).encode('utf-8'))
                data = BytesIO(json.dumps(payload).encode("utf-8"))
                client.put_object(
                    "pipelines",
                    self.file.lstrip("/"),
                    data=data,
                    length=data.getbuffer().nbytes,
                )
                break
            except Exception as e:
                if attempt < self.max_retries - 1:
                    time.sleep(self.retry_interval)
                else:
                    raise Exception(
                        f"Failed to edit file {self.file} after {self.max_retries} attempts."
                    )


class PipelineListView(APIView):
    keycloak_scopes = {
        "POST": "pipeline:add",
        "GET": "pipeline:read",
    }

    def __init__(self):
        self.permitted_characters_regex = re.compile(
            r'^[^\s!@#$%^&*()+=[\]{}\\|;:\'",<>/?]*$'
        )

    def get(self, request, query=None):
        """Endpoint for getting pipelines created by a user"""
        user_id = get_current_user_id(request)
        pipelines: list[dict] = []
        objects = client.list_objects(
            "pipelines",
            prefix=f"pipelines-created/{user_id}/",
            include_user_meta=True,
            recursive=True,
        )
        for obj in objects:
            parts = obj.object_name.split("/")
            pipeline_name = parts[2]
            if obj.object_name.endswith(".hpl"):
                object_name = obj.object_name.removeprefix(
                    f"pipelines-created/{user_id}/{pipeline_name}/"
                ).removesuffix(".hpl")

                metadata = get_pipeline_metadata(client, user_id, object_name)
                if query:
                    if re.search(query, object_name, re.IGNORECASE):
                        pipelines.append(
                            {
                                "name": object_name,
                                "description": metadata.get("description", ""),
                                "check_status": metadata.get("check_status", "failed"),
                                "check_text": metadata.get("check_text", ""),
                            })
                else:
                    pipelines.append(
                        {
                            "name": object_name,
                            "description": metadata.get("description", ""),
                            "check_status": metadata.get("check_status", "failed"),
                            "check_text": metadata.get("check_text", ""),
                            "created": metadata.get("created", ""),
                        }
                    )

        return Response(
            {"status": "success", "data": pipelines}, status=status.HTTP_200_OK
        )

    def post(self, request):
        """Create a pipeline from a chosen template for a specific user"""
        user_id = retrieve_current_user_id(request)
        name = request.data.get("name")
        description = request.data.get("description")
        template = request.data.get("template")
        encrypted_password = request.data.get("password")
        dataElements = request.data.get("dataElements")
        period = request.data.get("period")
        orgUnitLevel = request.data.get("orgUnitLevel")
        if not self.permitted_characters_regex.search(name):
            return Response(
                {
                    "status": "Fail",
                    "message": "Pipeline name contains unpermitted characters",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        pipeline_folder = f"pipelines-created/{user_id}/{name}/"
        hpl_file_path = f"{pipeline_folder}{name}.hpl"

        # Check if the folder already exists by listing its contents
        existing_objects = list(
            client.list_objects("pipelines", prefix=pipeline_folder)
        )
        if existing_objects:
            return Response(
                {
                    "status": "Fail",
                    "message": f"A pipeline with the name '{name}' already exists.",
                },
                status=409,
            )
        client_result = client.copy_object(
            "pipelines",
            hpl_file_path,
            CopySource("pipelines", f"templates/{template}"),
            metadata_directive=REPLACE,
        )
        if encrypted_password and dataElements and period and orgUnitLevel:
            password = decrypt_password(encrypted_password)
            try:
                dockerClient = docker.from_env()
                container = dockerClient.containers.get("hop-server")
                command = f"/opt/hop/hop-encrypt.sh -hop {password}"
                result = container.exec_run(command)
            except:
                return Response(
                    {"status": "error", "message": "Docker container error"},
                )

            if result.exit_code == 0:
                encryptedPassword = result.output.decode().strip()
            else:
                return Response(
                    {"status": "error", "message": f"Password encryption failed: {result.output.decode()}"},
                    status=500,
                )

            response = client.get_object("pipelines", hpl_file_path)
            xml_content = response.read()
            updated_content = update_hpl_file_password(xml_content, encryptedPassword)
            updated_content = update_hpl_file_data(updated_content, dataElements, period, orgUnitLevel )
            try:
                updated_bytes_io = BytesIO(updated_content.encode("utf-8"))
                length = len(updated_bytes_io.getvalue())
                client.put_object(
                    "pipelines",
                    hpl_file_path,
                    data=updated_bytes_io,
                    length=length,
                    content_type="application/xml"
                )
            except:
                return Response(
                    {"status": "error", "message": "Updating file in Minio failed"},
                )
        valid_pipeline, check_text = check_pipeline_validity(name, user_id)
        metadata = {
            "description": description,
            "created": datetime.utcnow().isoformat(),
            "check_status": "success" if valid_pipeline else "failed",
            "check_text": check_text,
        }
        save_pipeline_metadata(client, user_id, name, metadata)
        return Response({"status": "success"}, status=status.HTTP_200_OK)

class MergePipelineCreateView(APIView):
    def post(self, request):
        """
        Endpoint for creating a merge pipeline based on user input.
        """
        user_id = retrieve_current_user_id(request)
        name = request.data.get("name")
        harmonized_schema = request.data.get("harmonizedSchema")
        user_transforms = request.data.get("transforms")
        data_products = request.data.get("dataProducts")

        if isinstance(harmonized_schema, str):
            try:
                harmonized_schema = json.loads(harmonized_schema)
            except json.JSONDecodeError:
                return Response(
                    {"status": "Fail", "message": "Invalid JSON format for harmonizedSchema."},
                    status=status.HTTP_400_BAD_REQUEST
                )

        validation_errors = validate_transforms(user_transforms)
        if validation_errors:
            return Response(
                {"status": "Fail", "message": "Invalid transforms.", "errors": validation_errors},
                status=status.HTTP_400_BAD_REQUEST
            )

        input_paths = {}
        for data_product in data_products:
            dag_id = dag_display_name = data_product["name"]
            data_product_instance = DataProduct.objects.get(name=dag_id)
            owner_id = data_product_instance.owner_id
            data_product_path = f"{owner_id}/{dag_display_name}/{dag_id}.parquet"
            pipeline_input_path = f"external_files/{user_id}/{dag_id}.parquet"
            try:
                existing_objects = list(client.list_objects("pipelines", prefix=f"external_files/{user_id}/{dag_id}.parquet"))
                if existing_objects:
                    input_paths[dag_id] = f"/files/external_files/{dag_id}.parquet"
                    continue

                copy_source = CopySource("data-products", data_product_path)
                client_result = client.copy_object(
                    "pipelines",
                    pipeline_input_path,
                    copy_source,
                )
                input_paths[dag_id] = f"/files/external_files/{dag_id}.parquet"

            except Exception as e:
                print(f"Error while copying file {data_product_path}: {e}")
                return Response(
                    {"status": "Fail", "message": f"Error copying file: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR
                )
        try:
            generate_hop_pipeline(
                user_id=user_id,
                name=name,
                harmonized_schema=harmonized_schema,
                transforms=user_transforms,
                input_paths=input_paths,
            )
            return Response(
                {"status": "Success", "message": "Merge pipeline created successfully."},
                status=status.HTTP_200_OK
            )
        except Exception as e:
            return Response(
                {"status": "Fail", "message": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class PipelineDetailView(APIView):
    keycloak_scopes = {
        "GET": "pipeline:read",
        "PUT": "pipeline:update",
        "DELETE": "pipeline:delete",
    }

    def get(self, request, name=None):
        """
        Endpoint for getting details of pipeline
        """
        user_id = retrieve_current_user_id(request)
        # This is set to user_id folder since the hop instances are based on user_ids
        # If the hop instances are shared in an organization, this should be changed to a organization id
        user_file = f"../hop/data-orch.list_folder/{user_id}/data-orch.list"
        remote_file = f"/opened-pipelines/{user_id}/data-orch.list"
        try:
            # Automatically open user_file in visual editor when HopUI opens
            minio_access_key = os.getenv("MINIO_ACCESS_KEY")
            minio_secret_key = os.getenv("MINIO_SECRET_KEY")
            minio_host = os.getenv("MINIO_HOST")
            metadata = get_pipeline_metadata(client, user_id, name)
            minio_ftp = f"{minio_access_key}:{minio_secret_key}@{minio_host}"
            url = f"ftp://{minio_ftp}/pipelines/pipelines-created/{user_id}/{name}/{name}.hpl"
            payload = {"names": [url]}
            edit_hop = EditAccessProcess(file=remote_file)
            edit_hop.remote_request_edit(payload)

            if user_id in user_instances:
                hop_client = docker.from_env()
                user_hop_container = hop_client.containers.get(user_instances[user_id])

                mkdir_response = user_hop_container.exec_run("mkdir -p /usr/local/tomcat/webapps/ROOT/audit/default")
                if mkdir_response.exit_code != 0:
                    print(mkdir_response.output)
                    return Response(
                        {
                            "status": "error",
                            "message": f"Error creating directory in HopUI",
                        },
                        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    )

                hop_container_response = user_hop_container.exec_run(f"curl -o /usr/local/tomcat/webapps/ROOT/audit/default/data-orch.list ftp://{minio_access_key}:{minio_secret_key}@{minio_host}/pipelines/opened-pipelines/{user_id}/data-orch.list")

                if hop_container_response.exit_code != 0:
                    print(hop_container_response.output)
                    return Response(
                        {
                            "status": "error",
                            "message": f"Error opening pipeline in HopUI",
                        },
                        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    )

                # Updating private user-specific content in /files/external_files/ folder from minio
                user_hop_container.exec_run("rm -rf /files/external_files")
                user_hop_container.exec_run(f"mkdir -p /files/external_files/")
                user_hop_container.exec_run(
                    f"wget -r -nd ftp://{minio_access_key}:{minio_secret_key}@{minio_host}/pipelines/external_files/{user_id}/{name}/ -P /files/external_files/"
                )

                return Response(
                    {
                        "name": name,
                        "description": metadata.get("description", ""),
                        "check_status": metadata.get("check_status", ""),
                        "check_text": metadata.get("check_text", ""),
                        "created": metadata.get("created", ""),
                        "instance": user_instances[user_id],
                    },
                    status=status.HTTP_200_OK,
                )
            return Response(
                {
                    "name": name,
                    "description": metadata.get("description", ""),
                    "check_status": metadata.get("check_status", "failed"),
                    "check_text": metadata.get("check_text", ""),
                    "created": metadata.get("created", ""),
                },
                status=status.HTTP_200_OK,
            )
        except NameError as ne:
            return Response(
                {
                    "status": "error",
                    "message": f"NameError: {ne}",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        except Exception as e:
            return Response(
                {
                    "status": "error",
                    "message": f"An unexpected error occurred: {e}",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def put(self, request, name=None):
        user_id = retrieve_current_user_id(request)
        name = request.data.get("name")
        valid_pipeline, check_text = check_pipeline_validity(name, user_id)
        metadata = {
            "description": request.data.get("description"),
            "created": request.data.get("created"),
            "check_status": "success" if valid_pipeline else "failed",
            "check_text": check_text,
        }
        update_pipeline_metadata(client, user_id, name, metadata)
        return Response(
                {
                    "status": "success",
                },
                status=status.HTTP_200_OK,
            )

    def delete(self, request, name=None):
        """
        Endpoint for deleting a pipeline from local file system after downloading it from Minio
        """
        if not name:
            return Response(
                {"status": "fail", "message": "Pipeline name is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        local_file_path = f"/hop/pipelines/{name}.hpl"

        if os.path.exists(local_file_path):
            try:
                os.remove(local_file_path)
                return Response(
                    {
                        "status": "success",
                        "message": f"Pipeline {name} deleted successfully.",
                    },
                    status=status.HTTP_200_OK,
                )
            except Exception as e:
                return Response(
                    {"status": "error", "message": f"Error deleting file: {str(e)}"},
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )
        else:
            return Response(
                {"status": "fail", "message": f"Pipeline file {name}.hpl not found."},
                status=status.HTTP_404_NOT_FOUND,
            )


class PipelineDownloadView(APIView):
    keycloak_scopes = {
        "GET": "pipeline:read",
    }

    def get(self, request, name=None):
        """Download a specific pipeline."""
        user_id = retrieve_current_user_id(request)
        try:
            # Check if the pipeline exists
            client_response = client.get_object(
                "pipelines", f"pipelines-created/{user_id}/{name}/{name}.hpl"
            )

            # Read the data from the response
            data = client_response.read()

            # Set response headers for file download
            response = Response(data, content_type="application/octet-stream")
            response["Content-Disposition"] = f'attachment; filename="{name}.hpl"'
            return response
        except Exception as e:
            return Response(
                {
                    "status": "Fail",
                    "message": f"Failed to download pipeline {name}: {str(e)}",
                },
                status=status.HTTP_404_NOT_FOUND,
            )
        finally:
            client_response.close()
            client_response.release_conn()


class PipelineUploadView(APIView):
    parser_classes = (MultiPartParser,)
    keycloak_scopes = {
        "POST": "pipeline:add",
        "GET": "pipeline:read",
    }

    def __init__(self):
        self.permitted_characters_regex = re.compile(
            r'^[^\s!@#$%^&*()+=[\]{}\\|;:\'",<>/?]*$'
        )

    def post(self, request, format=None):
        """
        Endpoint for uploading a pipeline
        """
        user_id = retrieve_current_user_id(request)
        name = request.data.get("name")
        description = request.data.get("description")
        uploaded_file = request.FILES.get("uploadedFile")

        cd = pyclamd.ClamdNetworkSocket(host="clamav", port=3310)
        scan_result = cd.scan_stream(uploaded_file.read())
        if scan_result is not None:
            logging.error(f"Malicious Pipeline uploaded : {scan_result}")
            return Response({'errorMessage': f'Malicious File Upload: {scan_result}'}, status=status.HTTP_400_BAD_REQUEST)
        # seeking to 0 in the uploaded_file because scan_stream does not release the pointer
            return Response(
                {"errorMessage": f"Malicious File Upload: {scan_result}"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        # seeking to 0 in the uploaded_file because scan_stream does not release the pointer
        uploaded_file.seek(0)

        if not self.permitted_characters_regex.search(name):
            return Response(
                {
                    "status": "Fail",
                    "message": "Pipeline name contains unpermitted characters",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        if uploaded_file:
            # To check if file is valid we first have to have it saved on the local file system
            # todo: needs to be optimized no need to save pipeline locally for checking
            with open(f"/hop/pipelines/{name}.hpl", "wb") as f:
                for chunk in uploaded_file.chunks():
                    f.write(chunk)
            try:
                # Checks if an object with the same name exists
                client_response = client.get_object(
                    "pipelines", f"pipelines-created/{user_id}/{name}/{name}.hpl"
                )
                client_response.close()
                client_response.release_conn()
                return Response(
                    {
                        "status": "Fail",
                        "message": f"file already exists with the name {name}.hpl",
                    },
                    status=409,
                )
            except:
                with open(f"/hop/pipelines/{name}.hpl", "rb") as f:

                    client_result = client.put_object(
                        bucket_name="pipelines",
                        object_name=f"pipelines-created/{user_id}/{name}/{name}.hpl",
                        data=f,
                        length=os.path.getsize(f.name),
                    )
                # Upload new pipeline
                valid_pipeline, check_text = check_pipeline_validity(name, user_id)
                metadata = {
                    "description": description,  # no need to quote the description as it is now saved in a json files
                    "created": f"{datetime.utcnow()}",
                    "check_status": "success" if valid_pipeline else "failed",
                    "check_text": check_text,
                }
                save_pipeline_metadata(client, user_id, name, metadata)
                local_file_path = f"/hop/pipelines/{name}.hpl"

                if os.path.exists(local_file_path):
                    os.remove(local_file_path)
        return Response({"status": "success"}, status=status.HTTP_200_OK)


class PipelineUploadExternalFilesView(APIView):
    parser_classes = (MultiPartParser,)
    keycloak_scopes = {
        "POST": "pipeline:add",
        "GET": "pipeline:read",
    }

    def __init__(self):
        self.permitted_characters_regex = re.compile(
            r'^[^\s!@#$%^&*()+=[\]{}\\|;:\'",<>/?]*$'
        )

    def post(self, request, format=None):
        """
        Endpoint for uploading an external file to an existing pipeline
        """
        user_id = get_current_user_id(request)
        # name = request.data.get("name")
        # todo no need to pass a description for external files as this will never be used
        uploaded_file = request.FILES.get("uploadedFile")
        name = uploaded_file.name
        pipeline_name = request.data["pipeline"]
        file_extension = os.path.splitext(name)[1]
        if not file_extension:
            return Response(
                {
                    "status": "Fail",
                    "message": "Uploaded file does not have a valid extension",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        local_save_path = f"/hop/pipelines/external_files/{pipeline_name}/{name}"

        # Scan the file for viruses
        cd = pyclamd.ClamdNetworkSocket(host="clamav", port=3310)
        scan_result = cd.scan_stream(uploaded_file.read())
        if scan_result is not None:
            logging.error(f"Malicious Pipeline uploaded: {scan_result}")
            return Response(
                {"errorMessage": f"Malicious File Upload: {scan_result}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Reset the file pointer after scanning
        uploaded_file.seek(0)

        # Check for unpermitted characters in the name
        if not self.permitted_characters_regex.search(name):
            return Response(
                {
                    "status": "Fail",
                    "message": "Pipeline name contains unpermitted characters",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            os.makedirs(os.path.dirname(local_save_path), exist_ok=True)
            with open(local_save_path, "wb") as local_file:
                for chunk in uploaded_file.chunks():
                    local_file.write(chunk)

            object_name = f"external_files/{user_id}/{pipeline_name}/{name}"
            result = client.put_object(
                bucket_name="pipelines",
                object_name=object_name,
                data=open(local_save_path, "rb"),
                length=os.path.getsize(local_save_path),
            )
            return Response({"status": "success"}, status=status.HTTP_200_OK)
        except Exception as e:
            logging.error(f"Error uploading file: {str(e)}")
            return Response(
                {"status": "Fail", "message": "Error processing the uploaded file"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )


class PipelineDeleteView(APIView):
    keycloak_scopes = {
        "DELETE": "pipeline:delete",
    }

    def delete(self, request, name=None):
        """
        Endpoint for deleting a pipeline
        """
        # Disable all dags using the pipeline
        dag_ids = request.data.get("dags", [])

        result = self._deactivate_processes(dag_ids)
        if result["status"] == "failed":
            return Response(
                {"status": "failed", "message": result["message"]},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        # Back up and then delete the pipeline
        user_id = get_current_user_id(request)
        hpl_object_name = f"pipelines-created/{user_id}/{name}/{name}.hpl"
        json_object_name = f"pipelines-created/{user_id}/{name}/{name}.json"
        timestamp = datetime.now().strftime('%Y%m%d%H%M%S')
        backup_hpl_object_name = (
            f"pipelines-deleted/{user_id}/{name}_{timestamp}/{name}.hpl"
        )
        backup_json_object_name = (
            f"pipelines-deleted/{user_id}/{name}_{timestamp}/{name}.json"
        )

        try:
            hpl_meta_data = client.stat_object("pipelines", hpl_object_name)
            json_meta_data = client.stat_object("pipelines", json_object_name)
        except Exception:
            return Response(
                {
                    "status": "error",
                    "message": f"Files {name}.hpl and/or {name}.json not found",
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            client.copy_object(
                "pipelines",
                backup_hpl_object_name,
                CopySource("pipelines", hpl_object_name),
            )
            client.copy_object(
                "pipelines",
                backup_json_object_name,
                CopySource("pipelines", json_object_name),
            )
        except Exception:
            return Response(
                {
                    "status": "error",
                    "message": f"Unable to backup files",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        try:
            objects = client.list_objects("pipelines", prefix=f"pipelines-created/{user_id}/{name}/", include_version=True)
            print(objects)
            for obj in objects:
                client.remove_object("pipelines", obj.object_name, version_id=obj.version_id)
        except Exception:
            return Response(
                {
                    "status": "error",
                    "message": "Unable to delete the pipeline",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        try:
            external_objects = client.list_objects(
                "pipelines",
                prefix=f"external_files/{user_id}/{name}/",
                include_version=True
            )
            for obj in external_objects:
                client.remove_object("pipelines", obj.object_name, version_id=obj.version_id)
        except Exception:
            return Response(
                {
                    "status": "error",
                    "message": "Unable to delete external files of the pipeline",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response({"status": "success"}, status=status.HTTP_200_OK)

    def _deactivate_processes(self, dag_ids):
        if dag_ids is not None and dag_ids:
            all_successful = True
            messages = []
            deactivated_processes = []

            for dag_id in dag_ids:
                result = self._set_process_status(dag_id, True)
                if result["status"] == "failed":
                    all_successful = False
                    messages.append(result["message"])
                else:
                    deactivated_processes.append(dag_id)

            if all_successful:
                return {"status": "success"}
            else:
                # reactivate all deactivated processes
                for dag_id in deactivated_processes:
                    reactivation_result = self._set_process_status(dag_id, False)
                    messages.append(reactivation_result["message"])
                return {
                    "status": "failed",
                    "message": "One or more process deactivation failed.",
                    "errors": messages,
                }
        return {"status": "success"}

    def _set_process_status(self, dag_id, is_deactivated):
        route = f"{AirflowInstance.url}/dags/{dag_id}"

        try:
            # deactivate the process status
            airflow_toggle_response = requests.patch(
                route,
                auth=(AirflowInstance.username, AirflowInstance.password),
                json={"is_paused": is_deactivated},
            )

            if airflow_toggle_response.ok:
                return {"status": "success"}
            else:
                return {
                    "status": "failed",
                    "message": f"Failed to update process status for {dag_id}",
                }
        except Exception as e:
            return {
                "status": "failed",
                "message": f"Exception occured while updating process status {dag_id}: {str(e)}",
            }


class TemplateView(APIView):
    keycloak_scopes = {
        "GET": "pipeline:read",
        "POST": "pipeline:add",
    }

    def get(self, request, query: str = None):
        """Return hop templates from minio bucket"""
        user_id = retrieve_current_user_id(request)
        pipelines_templates = []

        try:
            # Function to process template objects
            def process_templates(templates, prefix):
                return [
                    {"name": template.object_name.removeprefix(prefix)}
                    for template in templates
                    if template.object_name.endswith(".hpl")
                    and (
                        not query
                        or re.search(
                            query,
                            template.object_name.removeprefix(prefix),
                            re.IGNORECASE,
                        )
                    )
                ]

            # Fetch global templates
            global_templates = client.list_objects("pipelines", prefix="templates/")
            pipelines_templates.extend(
                process_templates(global_templates, "templates/")
            )

            # Fetch user-specific templates
            if user_id:
                user_templates = client.list_objects(
                    "pipelines", prefix=f"templates/{user_id}/"
                )
                pipelines_templates.extend(
                    process_templates(user_templates, f"templates/{user_id}/")
                )

            return Response(
                {"status": "success", "data": pipelines_templates}, status=200
            )
        except Exception as e:
            return Response(
                {
                    "status": "error",
                    "message": f"Unable to fetch templates: {e}",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

    def post(self, request):
        user_id = retrieve_current_user_id(request)
        name = request.data.get("name", None)
        try:
            # save pipeline file as Template in Minio
            client.copy_object(
                "pipelines",
                f"templates/{user_id}/{name}.hpl",
                CopySource(
                    "pipelines", f"pipelines-created/{user_id}/{name}/{name}.hpl"
                ),
            )

            return Response({"status": "success"}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response(
                {
                    "status": "error",
                    "message": "Unable to save the pipeline {} as Template: {}".format(
                        name, e
                    ),
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
class DHIS2View(APIView):
    keycloak_scopes = {
        "GET": "pipeline:read",
    }

    def _make_request(self, base_url, endpoint, username, password): # helper function to make http requests
        url = urljoin(base_url, endpoint)
        try:
            response = requests.get(url, auth=(username, password))
            response.raise_for_status()
            return response.json()
        except requests.exceptions.RequestException as e:
            return {"status": "error", "message": str(e)}

    def get_resources(self, base_url, username, password):
        endpoint = "api/resources.json"
        return self._make_request(base_url, endpoint, username, password)

    def get_data_elements(self, base_url, username, password):
        endpoint = "api/dataElements?paging=false"
        return self._make_request(base_url, endpoint, username, password)

    def get_organisation_units_levels(self, base_url, username, password):
        endpoint = "api/organisationUnitLevels?paging=false"
        return self._make_request(base_url, endpoint, username, password)

    def get(self, request, resource : str = None): # Endpoint for querying DHIS2 resources, data elements, and organization units.
        base_url = request.query_params.get("base_url")
        username = request.query_params.get("username")
        password = request.query_params.get("password")
        password = decrypt_password(password)
        if not base_url or not username or not password:
            return Response(
                {"status": "error", "message": "base_url, username, and password are required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if resource == "resources":
            data = self.get_resources(base_url, username, password)
        elif resource == "dataElements":
            data = self.get_data_elements(base_url, username, password)
        elif resource == "organisationUnitLevels":
            data = self.get_organisation_units_levels(base_url, username, password)
        else:
            return Response(
                {"status": "error", "message": "Invalid resource specified"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if "status" in data and data["status"] == "error":
            return Response(data, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        return Response(data, status=status.HTTP_200_OK)
