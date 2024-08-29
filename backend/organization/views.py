from django.shortcuts import render
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from keycloak import KeycloakOpenIDConnection
from utils.keycloak_auth import get_keycloak_admin
# Create your views here.
class OrganizationsView(APIView):
    def get(self, request):
        '''Endpoint for listing all the Organizations in Speedymesh'''
        keycloak_admin = get_keycloak_admin()
        groups = keycloak_admin.get_groups()
        data = {"organizations": groups}
        return Response(data)

    

class OrganizationView(APIView):
    def get(self, request, id):
        '''Endpoint for viewing an Organization in Speedymesh'''
        keycloak_admin = get_keycloak_admin()
        group = keycloak_admin.get_group(id)
        data = {"organization": group}
        return Response(data)
    






