from django.shortcuts import render
from rest_framework.views import APIView
from utils.keycloak_auth import get_keycloak_admin
from django.http import JsonResponse
from access_request.models import AccessRequest
from uuid import UUID

# Create your views here.
class AccessRequests(APIView):
    def get(self, request):
        '''Endpoing for listing all the access requests'''
        keycloak_admin = get_keycloak_admin()

        current_user = request.current_user
        if current_user is None:
            return JsonResponse({"message": "Unauthorized"}, status=404)

        ### VERIFY IF THE USER HAS ROLE _team_admin
        is_team_admin = "team_admin" in current_user["roles"]

        if not is_team_admin:
            return JsonResponse({"message": "unauthorized"}, status=404)  
        team = current_user['team']

        ## Lising all access requests where resource_team == the admin's team

        access_requests = AccessRequest.objects.filter(resource_team=UUID(team))

        return JsonResponse({"access_requests": access_requests})

