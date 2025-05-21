from rest_framework.views import APIView 
import requests
from rest_framework.response import Response
import os
from dotenv import load_dotenv

load_dotenv()

base_url_gms = os.getenv("base_url_gms")
token_gms = os.getenv("token_gms")


class DatahubView(APIView):
    def get(self, request):
        """
        this API endpoint fetches all datasets from the GMS
        """
        
        if not base_url_gms or not token_gms:
            return Response({"error": "GMS base URL or token not set"}, status=400)
        
        headers = {
            "accept": "application/json",
            "Authorization": f"Bearer {token_gms}"
        }
        
        response = requests.get(f"{base_url_gms}/entity/dataset", headers=headers)
        
        if response.status_code == 200:
            data = response.json()
            return Response(data, status=200)
        else:
            return Response({"error": "failed to fetch datasets from GMS"}, status=response.status_code)
