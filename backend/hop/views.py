import os
import re
import time
from typing import List
from utils.keycloak_auth import retrieve_current_user_id, get_keycloak_admin
from utils.docker_container_manager import start_docker_container, stop_docker_container
from utils.nginx_config_manager import configure_hop_domain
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

def get_organization_name(user_id: str) -> str:
  # Retrieve team, roles, and organization from Keycloak
  try:
      keycloak_admin = get_keycloak_admin()
      user_groups = keycloak_admin.get_user_groups(user_id)
      if user_groups is None:
          raise Exception("User has no associated groups.")
      organization = next(
          (group['path'].split("/")[1] for group in user_groups if 'parentGroup' not in group or group['parentGroup'] == "/"),
          None
      )
      if organization is None:
          raise Exception("Organization not found.")

  except Exception as e:
      raise Exception(f"Failed to fetch user details from Keycloak: {str(e)}")
  return organization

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

user_instances = {} # dictionary of user_id:instance_id
instances_lock = threading.Lock()
nb_instances = int(os.getenv("NB_HOP_INSTANCES", "2"))
class UniqueDeque(deque):
  def append(self, item):
    if item not in self:
      super().append(item)

waiting_queue = UniqueDeque()  # queue to handle waiting users
container_threads = {}  # dictionary of user_id:thread

image = "speedymesh_hop:latest"
network = 'hop_domain'
docker_project_name = os.getenv("DOCKER_PROJECT_NAME", "speedymesh")
environment = {
  'HOP_KEYCLOAK_SELF_SIGNED_SSL': os.getenv('HOP_KEYCLOAK_SELF_SIGNED_SSL'),
  'HOP_KEYCLOAK_CLIENT_ID': os.getenv('HOP_KEYCLOAK_CLIENT_ID'),
  'HOP_KEYCLOAK_CLIENT_SECRET': os.getenv('HOP_KEYCLOAK_CLIENT_SECRET'),
  'HOP_KEYCLOAK_REALM': os.getenv('HOP_KEYCLOAK_REALM'),
  'HOP_KEYCLOAK_SERVER_URL': os.getenv('HOP_KEYCLOAK_SERVER_URL'),
  'HOP_KEYCLOAK_SSL_REQUIRED': os.getenv('HOP_KEYCLOAK_SSL_REQUIRED'),
  'HOP_KEYCLOAK_CONFIDENTIAL_PORT': os.getenv('HOP_KEYCLOAK_CONFIDENTIAL_PORT'),
  'HOP_KEYCLOAK_DISABLE_SSL_VERIFICATION': os.getenv('HOP_KEYCLOAK_DISABLE_SSL_VERIFICATION'),
}
minio_access_key=os.getenv("MINIO_ACCESS_KEY")
minio_secret_key=os.getenv("MINIO_SECRET_KEY")
minio_host = os.getenv("MINIO_HOST")

def get_assigned_instance(identifier):
  with instances_lock:
    if identifier in user_instances:
      return user_instances[identifier]
    elif len(user_instances) < nb_instances:
      assigned_hop_id = f'hop{uuid.uuid4().int % 10**16:016d}'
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

def start_hop_container(user_id, assigned_hop_id):
  start_docker_container(
    assigned_hop_id, image, environment,
    labels={"com.docker.compose.project": docker_project_name, "com.docker.compose.service": assigned_hop_id},
    network=docker_project_name + '_default'
  )
  configure_hop_domain(user_instances, assigned_hop_id)

  container_threads[user_id] = threading.Thread(target=stop_container_after_delay, args=(assigned_hop_id, 600)) # 10 minutes to launch the stop function
  container_threads[user_id].start()

def trigger_start_hop_next_user(notify = False):
  if waiting_queue:
    next_user_id = waiting_queue.popleft()
    try:
      assigned_hop_id = get_assigned_instance(next_user_id)
    except:
      return Response({'status': 'error', 'message': 'NOT_AVAILABLE'}, status=503)
    environment.update({'USER_ID': next_user_id})
    environment.update({'MINIO_ACCESS_KEY': minio_access_key})
    environment.update({'MINIO_SECRET_KEY': minio_secret_key})
    environment.update({'MINIO_HOST': minio_host})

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
        del container_threads[user_id]
        
        stop_docker_container(user_instances, container_identifier)
        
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
    environment.update({'USER_ID': user_id})
    environment.update({'MINIO_ACCESS_KEY': minio_access_key})
    environment.update({'MINIO_SECRET_KEY': minio_secret_key})
    environment.update({'MINIO_HOST': minio_host})

    try:
      start_hop_container(user_id, assigned_hop_id)
      return Response({'status': 'success', 'message': 'Instance assigned and container started.', 'instance': assigned_hop_id}, status=200)
    except Exception as e:
      return Response({'status': 'error', 'message': 'Cannot assign instance. Please try again later.'}, status=403)
