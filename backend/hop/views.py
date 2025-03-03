import os
import re
import time
from typing import List
from utils.keycloak_auth import retrieve_current_user_id
from utils.docker_container_manager import start_docker_container, stop_docker_container
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser
from core import settings
from utils.minio import client
from bs4 import BeautifulSoup
from django.http import HttpResponse
from django.core.files.storage import FileSystemStorage
from rest_framework.permissions import AllowAny
from django.utils.datastructures import MultiValueDictKeyError
import docker
import threading
import requests
from django.shortcuts import redirect
import uuid
from collections import deque
from channels.layers import get_channel_layer
from asgiref.sync import async_to_sync
from .instances import user_instances, instances_lock, nb_instances, waiting_queue, container_threads, available_instances

def get_file_by_name(filename: str)-> any:
  """Looks for a file by it name and return the found item"""
  if os.path.isfile(os.path.join(settings.HOP_FILES_DIR, filename)):
    return os.path.join(settings.HOP_FILES_DIR, filename)
  else:
    return False
  
def get_xml_content(content: str)-> any:
  """Receives a content, open and read it, then convert to xml format an return it"""
  contents = None
  # iterate over the file
  with open(content) as f:
    contents = f.read()
  return BeautifulSoup(contents, "xml")

class GetSingleHopAPIView(APIView):
    """
    Returns a single hop data in xml format
    """
    permission_classes = [AllowAny]

    def get(self, request, filename: str):
      """Returns a single file"""
      result = get_file_by_name(filename)
      if result:
        bs_content = get_xml_content(result)
        bs_data = bs_content.find("info")
        return HttpResponse(bs_data.prettify(), content_type="text/xml")
      else:
        return Response({'status': 'error', "message": "No match found! No filename match: {}".format(filename)}, status=404)

    def post(self, request, filename):
      """Receive a request and add a new tag"""
      result = get_file_by_name(filename)
      if result:
        bs_content = get_xml_content(result)
        # find the info tag content
        bsc_data = bs_content.find('info')

        # iterate over the request dict, find the xml tag and update it content
        for key, value in request.data.items():
          bs_data = bs_content.new_tag(key)
          bs_data.string = value
          bsc_data.append(bs_data) # append the new tag to the tree
        
        # find the info tag content and return as the response
        bsc_data = bs_content.find('info')
        return HttpResponse(bsc_data.prettify(), content_type="text/xml")
      else:
        return Response({'status': 'error', "message": "No match found! No filename match: {}".format(filename)}, status=404)
    
    def patch(self, request, filename):
      """Receive a request and update the file based on the request given"""
      result = get_file_by_name(filename)
      if result:
        bs_content = get_xml_content(result)

        # iterate over the request dict, find the xml tag and update it content
        for key, value in request.data.items():
          bs_data = bs_content.find(key)
          bs_data.string = value

        with open(filename, 'w') as f:
          # convert the files to a string and write to the file
          contents = "".join(str(item) for item in bs_content.contents)
          f.write(contents)
        
        # find the info tag content and return as the response
        bsc_data = bs_content.find('info')
        return HttpResponse(bsc_data.prettify(), content_type="text/xml")
      else:
        return Response({'status': 'error', "message": "No match found! No filename match: {}".format(filename)}, status=404)
      
    def delete(self, request, filename):
      """Receive a request and delete a tag (s) based on the request given"""
      result = get_file_by_name(filename)
      if result:
        bs_content = get_xml_content(result)

        # iterate over the request list
        for item in request.data['tags']:
          tag = bs_content.find(item) # find the xml tag
          tag.decompose() # remove the tag from the tree

        # find the info tag content and return as the response
        bsc_data = bs_content.find('info')
        return HttpResponse(bsc_data.prettify(), content_type="text/xml")
      else:
        return Response({'status': 'error', "message": "No match found! No filename match: {}".format(filename)}, status=404)
      
class NewHopAPIView(APIView):
  parser_classes = (MultiPartParser,)
  permission_classes = [AllowAny]

  def validate_file_extension(self, value):
    """Receives a file and validate it extension"""
    ext = os.path.splitext(value.name)[1]
    valid_extensions = ['.hpl']
    if not ext in valid_extensions:
      return 'File type not supported! Please upload a .hpl file.'

  def post(self, request):
    """Receives a request to upload a file and sends it to filesystem for now. Later the file will be uploaded to minio server."""
    try:
      file_obj = request.data['file']
      filename = request.data['filename']
      extensionError = self.validate_file_extension(file_obj)

      # validate the file extension
      if extensionError:
        return Response({'status': 'error', "message": extensionError}, status=500)
      
      # check that a filename is passed
      if(len(filename) != 0):
        # check if the filename does exist and throw error otherwise; save the file as the name passed
        if get_file_by_name(filename):
          return Response({'status': 'error', "message": '{} already exists'.format(filename)}, status=409)
        else:
          # replace the file storage from filestorage to minio
          # upload_file_to_minio("hop-bucket", file_obj)
          return Response({'status': 'success', "message": "template file uploaded successfully"}, status=200)
      else:
        # check if the filename does exist and throw error otherwise; save the file as it is
        if get_file_by_name(file_obj.name):
          return Response({'status': 'error', "message": '{} already exists'.format(file_obj.name)}, status=409)
        else:
          # replace the file storage from filestorage to minio
          # upload_file_to_minio("hop-bucket", file_obj)
          return Response({'status': 'success', "message": "template file uploaded successfully"}, status=200)
    except MultiValueDictKeyError:
      return Response({'status': 'error', "message": "Please provide a file to upload"}, status=500)

image = "speedymesh_hop:latest"
network = 'hop_domain'
docker_project_name = os.getenv("DOCKER_PROJECT_NAME", "speedymesh")
minio_access_key = os.getenv("MINIO_ACCESS_KEY")
minio_secret_key = os.getenv("MINIO_SECRET_KEY")
minio_host = os.getenv("MINIO_HOST")
environment = {
  'HOP_KEYCLOAK_SELF_SIGNED_SSL': os.getenv('HOP_KEYCLOAK_SELF_SIGNED_SSL'),
  'HOP_KEYCLOAK_CLIENT_ID': os.getenv('HOP_KEYCLOAK_CLIENT_ID'),
  'HOP_KEYCLOAK_CLIENT_SECRET': os.getenv('HOP_KEYCLOAK_CLIENT_SECRET'),
  'HOP_KEYCLOAK_REALM': os.getenv('HOP_KEYCLOAK_REALM'),
  'HOP_KEYCLOAK_SERVER_URL': os.getenv('HOP_KEYCLOAK_SERVER_URL'),
  'HOP_KEYCLOAK_SSL_REQUIRED': os.getenv('HOP_KEYCLOAK_SSL_REQUIRED'),
  'HOP_KEYCLOAK_CONFIDENTIAL_PORT': os.getenv('HOP_KEYCLOAK_CONFIDENTIAL_PORT'),
  'HOP_KEYCLOAK_DISABLE_SSL_VERIFICATION': os.getenv('HOP_KEYCLOAK_DISABLE_SSL_VERIFICATION'),
  'MINIO_ACCESS_KEY': minio_access_key,
  'MINIO_SECRET_KEY': minio_secret_key,
  'MINIO_HOST': minio_host,
  'USER_ID': 'default'
}

def assign_random_instance_name(instance_name = 'hop'):
  return f'{instance_name}{uuid.uuid4().int % 10**16:016d}'

def get_assigned_instance(identifier = ''):  
  total_instances = len(user_instances) + len(available_instances)
  with instances_lock:
    if identifier == '':
      assigned_hop_id = assign_random_instance_name()
      if total_instances < nb_instances:
        available_instances.append(assigned_hop_id)
        return assigned_hop_id
      raise Exception("No available instances.")
    
    if identifier in user_instances:
      client = docker.from_env()
      hop_container = client.containers.get(user_instances[identifier])
      hop_container.exec_run(f"curl -o /usr/local/tomcat/webapps/ROOT/audit/default/data-orch.list ftp://{minio_access_key}:{minio_secret_key}@{minio_host}/pipelines/opened-pipelines/{identifier}/data-orch.list")
      
      return user_instances[identifier]
    
    elif total_instances < nb_instances:
      if (len(available_instances) > 0): # if there are available instances
        assigned_hop_id = available_instances.pop()
        user_instances[identifier] = assigned_hop_id
        
        client = docker.from_env()
        hop_container = client.containers.get(assigned_hop_id)
        hop_container.exec_run(f"curl -o /usr/local/tomcat/webapps/ROOT/audit/default/data-orch.list ftp://{minio_access_key}:{minio_secret_key}@{minio_host}/pipelines/opened-pipelines/{identifier}/data-orch.list")
        
        return assigned_hop_id
      else:
        assigned_hop_id = assign_random_instance_name()
        user_instances[identifier] = assigned_hop_id
        return assigned_hop_id
    else:
      waiting_queue.append(identifier)
      print(f"User {identifier} has been added to the waiting queue.")
      print(f"Waiting queue: {waiting_queue}")
      raise Exception("No available instances. You have been added to the queue.")

def notify_user_waiting(user_id):
  channel_layer = get_channel_layer()
  async_to_sync(channel_layer.group_send)(
    f'hop_queue_{user_id}',
    {
      'type': 'hop_message',
      'message': 'AVAILABLE'
    }
  )

def start_hop_container(user_id = '', assigned_hop_id = ''):
  new_environment = environment.copy()
  new_environment['USER_ID'] = user_id
  
  start_docker_container(
    assigned_hop_id, image, new_environment,
    labels={"com.docker.compose.project": docker_project_name, "com.docker.compose.service": assigned_hop_id},
    network=docker_project_name + '_default'
  )

  # if(user_id != ''):
  #   container_threads[user_id] = threading.Thread(target=stop_container_after_delay, args=(assigned_hop_id, 600)) # 10 minutes to launch the stop function
  #   container_threads[user_id].start()

def trigger_start_hop_next_user(notify = False):
  if not waiting_queue:
    return None, None
    
  next_user_id = waiting_queue.popleft()
  try:
    assigned_hop_id = get_assigned_instance(next_user_id)
  except:
    return None, None

  start_hop_container(next_user_id, assigned_hop_id)
  if(notify):
    notify_user_waiting(next_user_id)
  return next_user_id, assigned_hop_id

def stop_container_after_delay(container_identifier, delay):
  time.sleep(delay)
  user_id = next(key for key, value in user_instances.items() if value == container_identifier)

  with instances_lock:
    if len(user_instances) >= nb_instances:
      if container_identifier in user_instances.values():
        del user_instances[user_id]
        if user_id in container_threads:
          del container_threads[user_id]
        
        stop_docker_container(container_identifier)
        
        trigger_start_hop_next_user(notify=True)
    # In case we want to add additional time for users to interact with the instance
    # else:
    #   container_threads[user_id].stop()
    #   container_threads[user_id] = threading.Thread(target=stop_container_after_delay, args=(assigned_hop_id, 600))
    #   container_threads[user_id].start()

class HopProxyAPIView(APIView):
  """
  Returns the id of the upstream HOP server based on user's organization id.
  """
  def get(self, request):
    # For the moment this function separates instances by user_id
    # Later on, we can use organisation_id (group_id) or any other identifier to group users
    user_id = retrieve_current_user_id(request)
    try:
      assigned_hop_id = get_assigned_instance(user_id)
    except:
      return Response({'status': 'error', 'message': 'NOT_AVAILABLE'}, status=503)

    try:
      start_hop_container(user_id, assigned_hop_id)
      return Response({'status': 'success', 'message': 'Instance assigned and container started.', 'instance': assigned_hop_id}, status=200)
    except Exception as e:
      return Response({'status': 'error', 'message': 'Cannot assign instance. Please try again later.'}, status=403)
