from django.db import models
import uuid

# Create your models here.
class AccessRequest(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    requester = models.UUIDField(default=uuid.uuid4, editable=False) ## The id of the user who requested the access
    requester_team = models.UUIDField(default=uuid.uuid4, editable=False) # The id of the requested team
    resource = models.UUIDField(editable=False) ## The resource id 
    resource_team = models.UUIDField(editable=False) ## The id of the team who made the resource
    resource_type = models.CharField(max_length=100) # DATA_PRODUCT or DASHBOARD 
    creation_date = models.DateField(auto_now_add=True)
    status = models.CharField(max_length=100) ## pending - approved - denied
    access_type = models.CharField(max_length=100) ## readonly - editing
    resource_name = models.CharField(max_length=100)
    user_language = models.CharField(max_length=100)
    access_scope = models.CharField(max_length=100)
    purpose = models.CharField(max_length=100)
    team_name = models.CharField(max_length=100)


