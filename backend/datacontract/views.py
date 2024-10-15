from rest_framework.viewsets import ViewSet
from rest_framework.response import Response
from rest_framework import status
from .models import DataContract
from .serializers import DataContractSerializer
from django.utils import timezone
from django.core.paginator import Paginator, PageNotAnInteger, EmptyPage
from utils.keycloak_auth import get_keycloak_admin



class DataContractViewSet(ViewSet):
    """
    ViewSet for retrieving, updating, and deleting DataContract objects in the DB.
    """
    
    """keycloak_scopes = {
        "GET": "data-contract:read",
        "PUT": "data-contract:update",
        "DELETE": "data-contract:delete",
    }"""
    
    serializer_class = DataContractSerializer
    
    
    def list(self, request):
        team = request.GET.get('team')
        dp = request.GET.get('dataproduct')
        search_name = request.GET.get('search_name')
        
        # filter queryset based on parameters
        if team and dp is None:
            queryset = DataContract.objects.filter(team=team)
        elif team is None and dp:
            queryset = DataContract.objects.filter(data_product=dp)
        elif team and dp:
            queryset = DataContract.objects.filter(team=team, data_product=dp)
        else:
            queryset = DataContract.objects.all()
        
        # case insensitive search by name
        if search_name:
            queryset = queryset.filter(name__icontains=search_name)
        
        paginator = Paginator(queryset, 6)  # page size of 6
        page_number = request.GET.get('page', 1)
        
        try:
            page_obj = paginator.page(page_number)
        except PageNotAnInteger:
            return Response({"error": "Invalid page number"}, status=status.HTTP_400_BAD_REQUEST)
        except EmptyPage:
            return Response({"error": "Page not found"}, status=status.HTTP_404_NOT_FOUND)
        
        serializer = self.serializer_class(page_obj.object_list, many=True)
        
        return Response({
            'i': page_obj.number,
            'n': paginator.num_pages,
            'data': serializer.data
        })

    
    def retrieve(self, request, pk=None):
        """Retrieve a specific DataContract by ID and fetch the owner's email from Keycloak"""
        try:
            # Fetch the DataContract object from the database
            data_contract = DataContract.objects.get(id=pk)
            
            keycloak_admin = get_keycloak_admin()
            
            # Fetch user information from Keycloak using the owner_id from the DataContract
            owner_id = data_contract.owner_id
            owner_email = None  # Default to None if user not found

            try:
                # Attempt to get user info from Keycloak
                owner_info = keycloak_admin.get_user(owner_id)
                owner_email = owner_info.get('email', None)  # Handle if email is not present
            except Exception:
                # If Keycloak lookup fails, we just return None for the email
                owner_email = None
            
            # Serialize the DataContract
            serializer = DataContractSerializer(data_contract)
            data = serializer.data
            
            # Add the owner's email to the response
            data['owner_email'] = owner_email
            
            return Response(data, status=status.HTTP_200_OK)
        
        except DataContract.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)

    def update(self, request, pk=None):
        """Update an existing DataContract"""
        try:
            data_contract = DataContract.objects.get(id=pk)
        except DataContract.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)

        # Partially update the fields from the request data
        serializer = DataContractSerializer(data_contract, data=request.data, partial=True)

        if serializer.is_valid():
            # Update the 'last_update' field
            data_contract.last_update = timezone.now().date()

            # Save the rest of the changes via the serializer
            serializer.save()

            return Response(serializer.data, status=status.HTTP_200_OK)
        else:
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def destroy(self, request, pk=None):
        """Delete a DataContract from the database"""
        try:
            data_contract = DataContract.objects.get(id=pk)
            data_contract.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        except DataContract.DoesNotExist:
            return Response({"error": "DataContract not found"}, status=status.HTTP_404_NOT_FOUND)
